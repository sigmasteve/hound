import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowsClockwiseIcon, CheckIcon, HeartbeatIcon, MedalIcon, PersonSimpleRunIcon, UsersThreeIcon, WatchIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { distanceUnit } from '../units/distance';
import { dayDiff, distText, finishClock, paceClock, predictFinish, type WorkoutKind } from './plan';
import { endPlan, getRaceState, markDay, noteRacePlan, onRaceState, pausePlan, cachedRaceState, setCoachWorkout, type PlanDay, type RaceState } from './trainApi';
import { KIND_COLOR, isRun, phasesOf, raceTitle, shortDay, todayTraining } from './trainView';

// The plan (0404; Rt2 and Rt5 of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY):
// where you are in the weeks, this week's runs, what the runs so far say
// your finish will be, today's workout with Start with Hound, and the race's
// finish card once it's run.

const KIND_WORD: Record<WorkoutKind, string> = { easy: 'Easy', long: 'Long', intervals: 'Intervals', tempo: 'Tempo', strength: 'Strength', race: 'Race' };

export function TrainPlanScreen({
  onBack,
  onSetup,
  onRecord,
  onOpenClub,
}: {
  onBack: () => void;
  onSetup: () => void;
  onRecord: () => void;
  onOpenClub: (clubId: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const unit = distanceUnit();
  const [s, setS] = useState<RaceState | null>(cachedRaceState());
  const [refreshing, setRefreshing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [marking, setMarking] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setS(await getRaceState());
      setProblem(null);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Couldn’t load your plan.');
    }
  }, []);
  useEffect(() => {
    noteRacePlan('open');
    load();
    return onRaceState(setS);
  }, [load]);

  if (!s)
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.pad}><BackRow label="Back" onBack={onBack} /></View>
        {problem ? <Text style={[styles.small, { margin: 16 }]}>{problem}</Text> : <ActivityIndicator color={colors.accent} style={{ marginTop: 60 }} />}
      </SafeAreaView>
    );
  if (!s.plan) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.pad}><BackRow label="Back" onBack={onBack} /></View>
        <View style={{ padding: 24, gap: 12, alignItems: 'center' }}>
          <Text style={{ fontSize: 48 }}>🏁</Text>
          <Text style={styles.h1}>Train for a race</Text>
          <Text style={[styles.body, { textAlign: 'center' }]}>
            A 5K, a 10K, a half, a marathon or your own distance: a plan of weeks from where you are now, your runs ticked as they sync.
          </Text>
          <Pressable onPress={onSetup} style={[styles.primary, { alignSelf: 'stretch' }]} accessibilityRole="button">
            <Text style={styles.primaryText}>Pick a race</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const p = s.plan;
  const ws = s.workouts ?? [];
  const today = s.today!;
  const t = todayTraining(s)!;
  const phases = phasesOf(p);
  const phase = phases.find((ph) => t.week >= ph.from && t.week <= ph.to)?.name ?? 'Build';
  const done = p.status === 'done';
  const predicted = predictFinish(ws.filter((w) => w.done), p.distance, p.race_mi, p.style);
  const planned = p.goal_pace_s ? Math.round(p.goal_pace_s * p.race_mi) : null;
  const thisWeek = ws.filter((w) => w.week === t.week);
  const todayW = t.today && !t.today.done ? t.today : null;

  const startWith = async (w: PlanDay) => {
    noteRacePlan('start_hound');
    await setCoachWorkout(w);
    onRecord();
  };

  const pause = () =>
    p.status === 'paused'
      ? pausePlan(false).catch((e) => Alert.alert('Couldn’t', e.message))
      : Alert.alert('Pause the plan?', p.race_date ? 'Sick or away: missed days aren’t moved while it’s paused. Race day stays.' : 'Sick or away: when you’re back, the plan moves on by the weeks you were away.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Pause', onPress: () => pausePlan(true).catch((e) => Alert.alert('Couldn’t', e.message)) },
        ]);
  const end = () =>
    Alert.alert('End this plan?', 'What you’ve run stays in Move. You can start another any time.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'End it', style: 'destructive', onPress: () => endPlan().catch((e) => Alert.alert('Couldn’t', e.message)) },
    ]);

  const raceW = ws.find((w) => w.kind === 'race');
  const sub = done
    ? 'Finished'
    : p.status === 'paused'
      ? 'Paused'
      : `Week ${t.week} of ${p.weeks}${t.daysToRace != null ? ` · ${t.daysToRace === 0 ? 'race day!' : `${t.daysToRace} day${t.daysToRace === 1 ? '' : 's'} to go`}` : ''}`;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.pad}><BackRow label="Back" onBack={onBack} /></View>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <View style={styles.head}>
          <Text style={{ fontSize: 30 }}>🏁</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.h1} numberOfLines={1}>{raceTitle(p)}</Text>
            <Text style={styles.small}>{sub}</Text>
          </View>
        </View>

        {done && (
          <View style={[styles.card, { backgroundColor: withAlpha('#e0b84f', 0.18), gap: 8 }]}>
            <View style={styles.row}>
              <MedalIcon size={30} color="#e0b84f" weight="fill" />
              <Text style={[styles.h2, { flex: 1 }]}>You finished!{p.finish_s ? ` ${finishClock(p.finish_s)}` : ''}</Text>
            </View>
            {p.finish_mi && p.finish_s ? (
              <Text style={styles.body}>
                {distText(p.finish_mi, unit)} · {paceClock(p.finish_s / p.finish_mi, unit)} /{unit}
                {planned ? ` · ${Math.abs(p.finish_s - planned) < 60 ? 'right on your plan' : `${finishClock(Math.abs(p.finish_s - planned))} ${p.finish_s < planned ? 'faster' : 'slower'} than your plan said`}` : ''}
              </Text>
            ) : null}
            <View style={styles.chips}>
              <View style={styles.gold}><Text style={styles.goldText}>+{s.finish_bones} Bones</Text></View>
              <View style={styles.gold}><Text style={styles.goldText}>Finisher medal</Text></View>
              <View style={styles.gold}><Text style={styles.goldText}>Finisher Collar</Text></View>
            </View>
            <Text style={styles.small}>{p.bones.toLocaleString()} Bones from this plan in all. The collar is in your Kennel.</Text>
            <Pressable onPress={onSetup} style={styles.primary} accessibilityRole="button"><Text style={styles.primaryText}>Plan the next race</Text></Pressable>
          </View>
        )}

        {/* The weeks, coloured by phase, this one ringed. */}
        <View style={styles.phaseBar}>
          {Array.from({ length: p.weeks }, (_, i) => i + 1).map((w) => {
            const ph = phases.find((x) => w >= x.from && w <= x.to)?.name ?? 'Build';
            const col = ph === 'Base' ? '#4fbf7a' : ph === 'Build' ? '#4f8fe0' : ph === 'Peak' ? '#e8892b' : '#e0b84f';
            return <View key={w} style={[styles.phaseSeg, { backgroundColor: withAlpha(col, w <= t.week ? 1 : 0.35) }, w === t.week && !done && styles.phaseNow]} />;
          })}
        </View>
        <View style={styles.rowBetween}>
          {phases.map((ph) => (
            <Text key={ph.name} style={[styles.tiny, ph.name === phase && !done && { color: colors.text, fontFamily: font.headingSemibold }]}>{ph.name}</Text>
          ))}
        </View>

        {!done && (
          <View style={styles.two}>
            <View style={[styles.card, { flex: 1 }]}>
              <Text style={styles.tiny}>THIS WEEK</Text>
              <Text style={styles.big}>{distText(t.weekDoneMi, unit).replace(` ${unit}`, '')} of {distText(t.weekMi, unit)}</Text>
              <View style={styles.track}><View style={[styles.fill, { width: `${t.weekMi ? Math.min(100, (t.weekDoneMi / t.weekMi) * 100) : 0}%` }]} /></View>
            </View>
            <View style={[styles.card, { flex: 1 }]}>
              <Text style={styles.tiny}>ON TRACK</Text>
              <Text style={styles.big}>{predicted ? finishClock(predicted) : planned ? finishClock(planned) : '—'}</Text>
              <Text style={styles.small}>
                {predicted && planned
                  ? Math.abs(predicted - planned) < 60
                    ? 'right on your plan'
                    : `${finishClock(Math.abs(predicted - planned))} ${predicted < planned ? 'faster' : 'slower'} than planned`
                  : 'your plan’s finish'}
              </Text>
            </View>
          </View>
        )}

        {!done && todayW && todayW.kind !== 'strength' && (
          <View style={[styles.card, { gap: 8 }]}>
            <Text style={styles.tiny}>TODAY</Text>
            <Text style={styles.h2}>{todayW.title}</Text>
            <TargetLine w={todayW} unit={unit} styles={styles} colors={colors} />
            <View style={styles.two}>
              <Pressable onPress={() => startWith(todayW)} style={[styles.primary, { flex: 1 }]} accessibilityRole="button">
                <Text style={styles.primaryText}>▶ Start with Hound</Text>
              </Pressable>
              <Pressable onPress={() => { noteRacePlan('watch'); Alert.alert('Run with your watch', 'When the run syncs to Health, Hound ticks today’s workout by itself.'); }} style={[styles.secondary, { flex: 1 }]} accessibilityRole="button">
                <Text style={styles.secondaryText}>I’ll use my watch</Text>
              </Pressable>
            </View>
          </View>
        )}

        {!done && <Text style={styles.label}>{`WEEK ${t.week} · ${phase.toUpperCase()}`}</Text>}
        {(done ? [] : thisWeek).map((w) => (
          <DayRow key={w.id} w={w} today={today} unit={unit} styles={styles} colors={colors} marking={marking === w.id}
            onMark={() => setMarking(marking === w.id ? null : w.id)} onStart={() => startWith(w)} onSaved={() => setMarking(null)} />
        ))}
        {!done && (
          <View style={styles.note}>
            <ArrowsClockwiseIcon size={16} color={withAlpha(colors.text, 0.7)} />
            <Text style={[styles.small, { flex: 1 }]}>
              Missed a run? The week moves it, never two hard days side by side. A week with 3 runs in 4 done: {s.week_bones} Bones. The race: {s.finish_bones} Bones, a medal and the Finisher Collar.
            </Text>
          </View>
        )}

        <Pressable onPress={() => setShowAll((v) => !v)} style={styles.rowBetween} accessibilityRole="button">
          <Text style={styles.label}>ALL {p.weeks} WEEKS</Text>
          <Text style={styles.link}>{showAll ? 'Hide' : 'Show'}</Text>
        </Pressable>
        {showAll &&
          Array.from({ length: p.weeks }, (_, i) => i + 1).map((w) => {
            const wk = ws.filter((x) => x.week === w && isRun(x.kind));
            const long = wk.find((x) => x.kind === 'long' || x.kind === 'race');
            const ph = phases.find((x) => w >= x.from && w <= x.to)?.name ?? '';
            const paid = s.weeks_paid?.includes(w);
            return (
              <View key={w} style={[styles.weekRow, w === t.week && !done && { borderColor: colors.accent }]}>
                <Text style={[styles.body, { width: 64 }]}>Week {w}</Text>
                <Text style={[styles.small, { width: 54 }]}>{ph}</Text>
                <Text style={[styles.small, { flex: 1 }]} numberOfLines={1}>
                  {wk.length} {p.style === 'walk' ? 'walks' : 'runs'} · {long ? (long.kind === 'race' ? 'race' : `long ${distText(long.miles, unit)}`) : '—'}
                </Text>
                <Text style={styles.small}>{wk.filter((x) => x.done).length}/{wk.length}</Text>
                {paid ? <CheckIcon size={14} color={colors.green} weight="bold" /> : null}
              </View>
            );
          })}

        {p.club_id ? (
          <Pressable onPress={() => onOpenClub(p.club_id!)} style={styles.cardRow} accessibilityRole="button">
            <UsersThreeIcon size={22} color={colors.accent} />
            <Text style={[styles.body, { flex: 1 }]}>Training with your club’s race group</Text>
            <Text style={styles.link}>Club ›</Text>
          </Pressable>
        ) : null}

        {!done && (
          <View style={styles.two}>
            <Pressable onPress={pause} style={[styles.secondary, { flex: 1 }]} accessibilityRole="button">
              <Text style={styles.secondaryText}>{p.status === 'paused' ? 'Back to the plan' : 'Pause the plan'}</Text>
            </Pressable>
            <Pressable onPress={end} style={[styles.quiet, { flex: 1 }]} accessibilityRole="button">
              <Text style={styles.quietText}>End plan</Text>
            </Pressable>
          </View>
        )}
        {!done && raceW && dayDiff(raceW.day, today) <= 6 && (
          <Text style={[styles.small, { textAlign: 'center' }]}>
            No race near you? Run the distance any day this week with Hound’s Record or your watch, and it counts as the race.
          </Text>
        )}
        {problem ? <Text style={[styles.small, { color: colors.amber }]}>{problem}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type Styles = ReturnType<typeof makeStyles>;

export function TargetLine({ w, unit, styles, colors }: { w: PlanDay; unit: 'mi' | 'km'; styles: Styles; colors: Palette }) {
  const pace = w.target.pace_s;
  if (w.kind === 'strength') return <Text style={styles.small}>A strength routine from Move. A watch’s strength workout ticks it too.</Text>;
  return (
    <View style={styles.row}>
      {w.target.hr_max ? <HeartbeatIcon size={16} color={colors.accent} /> : <PersonSimpleRunIcon size={16} color={colors.accent} />}
      <Text style={[styles.small, { flex: 1 }]}>
        {w.target.hr_max ? `Keep your heart rate under ${w.target.hr_max}${pace ? ` or about ${paceClock(pace, unit)} /${unit}` : ''}. Conversation pace.` : pace ? `About ${paceClock(pace, unit)} /${unit}.` : ''}
        {w.kind === 'intervals' ? ' The fast parts quicker, the rest easy.' : w.kind === 'tempo' ? ' Comfortably hard in the middle.' : ''}
      </Text>
    </View>
  );
}

function DayRow({
  w,
  today,
  unit,
  styles,
  colors,
  marking,
  onMark,
  onStart,
  onSaved,
}: {
  w: PlanDay;
  today: string;
  unit: 'mi' | 'km';
  styles: Styles;
  colors: Palette;
  marking: boolean;
  onMark: () => void;
  onStart: () => void;
  onSaved: () => void;
}) {
  const [mi, setMi] = useState(String(unit === 'km' ? Math.round(w.miles * 1.609344 * 10) / 10 : w.miles));
  const [min, setMin] = useState('');
  const [busy, setBusy] = useState(false);
  const past = dayDiff(w.day, today) <= 0;
  const col = KIND_COLOR[w.kind];
  const status = w.done
    ? `✓ ${w.done_mi ? distText(w.done_mi, unit) : 'Done'}${w.done_source === 'hand' ? ' · typed in' : w.done_source?.startsWith('hound:') ? ' · Hound' : w.done_source && w.done_source !== 'strength' ? ' · watch' : ''}`
    : w.missed
      ? 'Missed'
      : w.moved_from
        ? `Moved from ${shortDay(w.moved_from, today)}`
        : '';
  const save = async () => {
    setBusy(true);
    try {
      const m = parseFloat(mi);
      const miles = Number.isFinite(m) ? (unit === 'km' ? m / 1.609344 : m) : undefined;
      await markDay(w.id, true, w.kind === 'strength' ? undefined : miles, w.kind === 'strength' ? undefined : parseInt(min, 10) || undefined);
      onSaved();
    } catch (e) {
      Alert.alert('Couldn’t mark it', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={[styles.dayRow, w.day === today && { borderColor: colors.accent }]}>
      <View style={styles.row}>
        <View style={[styles.kindDot, { backgroundColor: w.done ? colors.green : withAlpha(col, w.missed ? 0.35 : 1) }]}>
          {w.done ? <CheckIcon size={14} color="#fff" weight="bold" /> : w.kind === 'strength' ? null : <Text style={styles.kindDotText}>{KIND_WORD[w.kind][0]}</Text>}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.tiny}>{shortDay(w.day, today).toUpperCase()}</Text>
          <Text style={[styles.body, w.missed && { opacity: 0.5 }]}>{w.title}</Text>
          {status ? <Text style={[styles.small, w.done && { color: colors.green }]}>{status}</Text> : null}
        </View>
        {!w.done && past && !w.missed && w.kind !== 'strength' && w.day === today && (
          <Pressable onPress={onStart} style={styles.miniBtn} accessibilityRole="button" accessibilityLabel={`Start ${w.title} with Hound`}>
            <Text style={styles.miniBtnText}>▶</Text>
          </Pressable>
        )}
        {!w.done && past && (
          <Pressable onPress={onMark} style={styles.miniGhost} accessibilityRole="button" accessibilityLabel="Mark it done">
            <WatchIcon size={14} color={colors.text} />
            <Text style={styles.miniGhostText}>Done</Text>
          </Pressable>
        )}
      </View>
      {marking && (
        <View style={{ gap: 8, marginTop: 8 }}>
          {w.kind !== 'strength' ? (
            <>
              <Text style={styles.small}>Not using Health? Type it in.</Text>
              <View style={styles.two}>
                <TextInput value={mi} onChangeText={setMi} keyboardType="decimal-pad" style={[styles.input, { flex: 1 }]} placeholder={unit} placeholderTextColor={withAlpha(colors.text, 0.4)} accessibilityLabel={`Distance in ${unit}`} />
                <TextInput value={min} onChangeText={setMin} keyboardType="number-pad" style={[styles.input, { flex: 1 }]} placeholder="minutes" placeholderTextColor={withAlpha(colors.text, 0.4)} accessibilityLabel="Minutes" />
              </View>
            </>
          ) : (
            <Text style={styles.small}>Did your strength day without a watch? Mark it.</Text>
          )}
          <Pressable onPress={save} disabled={busy} style={[styles.primary, { minHeight: 44 }, busy && { opacity: 0.5 }]} accessibilityRole="button">
            <Text style={styles.primaryText}>{busy ? 'Saving…' : 'Mark it done'}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    pad: { paddingHorizontal: 12 },
    scroll: { padding: 16, gap: 10, paddingBottom: 40 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    h1: { fontFamily: font.headingSemibold, fontSize: 24, color: colors.text },
    h2: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    big: { fontFamily: font.headingSemibold, fontSize: 19, color: colors.text },
    label: { fontFamily: font.headingSemibold, fontSize: 12, letterSpacing: 0.8, color: withAlpha(colors.text, 0.6), marginTop: 6 },
    tiny: { fontSize: 11, letterSpacing: 0.5, color: withAlpha(colors.text, 0.6) },
    small: { fontSize: 13, color: withAlpha(colors.text, 0.65), lineHeight: 18 },
    body: { fontSize: 15, color: colors.text, lineHeight: 20 },
    link: { fontSize: 14, color: colors.accentActive, fontFamily: font.headingSemibold },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    two: { flexDirection: 'row', gap: 8 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    card: { borderRadius: 16, padding: 12, gap: 4, backgroundColor: colors.surface },
    cardRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, padding: 12, backgroundColor: colors.surface },
    gold: { borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: withAlpha('#e0b84f', 0.3) },
    goldText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    phaseBar: { flexDirection: 'row', gap: 3, height: 12 },
    phaseSeg: { flex: 1, borderRadius: 3 },
    phaseNow: { borderWidth: 2, borderColor: colors.text },
    track: { height: 6, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.12), marginTop: 6 },
    fill: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
    note: { flexDirection: 'row', gap: 8, borderRadius: 14, padding: 10, backgroundColor: colors.surface },
    weekRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, padding: 10, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: 'transparent' },
    dayRow: { borderRadius: 14, padding: 10, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: 'transparent' },
    kindDot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    kindDotText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 13 },
    miniBtn: { width: 40, height: 36, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    miniBtnText: { color: '#fff', fontSize: 15 },
    miniGhost: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 36, paddingHorizontal: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.08) },
    miniGhostText: { fontSize: 13, color: colors.text },
    input: { minHeight: 44, borderRadius: 12, paddingHorizontal: 12, fontSize: 15, color: colors.text, backgroundColor: withAlpha(colors.text, 0.06) },
    primary: { minHeight: 52, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
    primaryText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 16 },
    secondary: { minHeight: 52, borderRadius: 16, backgroundColor: withAlpha(colors.accent, 0.16), alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
    secondaryText: { color: colors.accentActive, fontFamily: font.headingSemibold, fontSize: 15 },
    quiet: { minHeight: 52, borderRadius: 16, backgroundColor: withAlpha(colors.text, 0.06), alignItems: 'center', justifyContent: 'center' },
    quietText: { color: colors.text, fontSize: 15 },
  });
}
