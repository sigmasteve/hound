import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CaretLeftIcon, CaretRightIcon, HeartbeatIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { useRestingHeartRate } from '../health/useRestingHeartRate';
import { watchMax } from '../breathless/breathless';
import { distanceUnit } from '../units/distance';
import {
  MIN_WEEKS,
  RACE_NAME,
  addDays,
  buildPlan,
  dayDiff,
  distText,
  finishClock,
  localToday,
  mondayOf,
  paceClock,
  raceMiles,
  type PlanInput,
  type RaceDistance,
  type RunLevel,
  type RunStyle,
} from './plan';
import { cachedRaceState, createPlan, getRunHistory, noteRacePlan, type RunHistory } from './trainApi';
import { checkFacts, checkPlan, fixMenu, noteRaceCheck, SUGGESTED_WEEKS, type Fix, type PlanCheck } from './planCheck';
import { PlanCheckCard } from './PlanCheck';
import { useHoundProfile } from '../growth/useHoundProfile';

// Pick the race (0404; Rt1 of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY):
// the distance (the four, or your own), race day or none yet, where you are
// now (Health's last 4 weeks, or typed in: Steve, "if they aren't using
// Health, allow for manual input"), the days you run and how. The plan is
// built on the phone as you go and shown before you start it.

const DISTANCES: RaceDistance[] = ['5k', '10k', 'half', 'marathon', 'custom'];
const SHORT: Record<RaceDistance, string> = { '5k': '5K', '10k': '10K', half: 'Half', marathon: 'Marathon', custom: 'Your own' };
const DAY_LETTER = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAME = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const LEVELS: { id: RunLevel; label: string }[] = [
  { id: 'starting', label: 'Just starting' },
  { id: 'some', label: 'Some running' },
  { id: 'raced', label: 'Raced before' },
];
const STYLES: { id: RunStyle; label: string }[] = [
  { id: 'run', label: 'Run' },
  { id: 'runwalk', label: 'Run / walk' },
  { id: 'walk', label: 'Walk it' },
];

function dateLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function TrainSetupScreen({
  onBack,
  onStarted,
  clubId,
  clubName,
  presetDistance,
}: {
  onBack: () => void;
  onStarted: () => void;
  clubId?: string | null;
  clubName?: string | null;
  presetDistance?: RaceDistance | null;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const resting = useRestingHeartRate();
  const unit = distanceUnit();
  const today = useMemo(() => localToday(), []);

  const [distance, setDistance] = useState<RaceDistance>(presetDistance ?? 'half');
  const [customMi, setCustomMi] = useState(5);
  const [hasRace, setHasRace] = useState(true);
  const [raceDate, setRaceDate] = useState(() => addDays(mondayOf(today), (SUGGESTED_WEEKS[presetDistance ?? 'half'] - 1) * 7 + 6));
  const [weeks, setWeeks] = useState(12);
  const [name, setName] = useState('');
  const [level, setLevel] = useState<RunLevel>('some');
  const [style, setStyle] = useState<RunStyle>('run');
  const [runDays, setRunDays] = useState<number[]>([1, 3, 5]);
  const [longDay, setLongDay] = useState(5);
  const [history, setHistory] = useState<RunHistory | null | undefined>(undefined);
  const [manual, setManual] = useState(false);
  const [manRuns, setManRuns] = useState(2);
  const [manLong, setManLong] = useState(3);
  const [manPace, setManPace] = useState<number | null>(null);
  const [maxHr, setMaxHr] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // Your hound's check (0410): run on Start, for the plan as it is then.
  const [check, setCheck] = useState<PlanCheck | null>(null);
  const [checkedKey, setCheckedKey] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const houndName = useHoundProfile().profile?.name ?? null;
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    noteRacePlan('open');
    getRunHistory()
      .then((h) => {
        setHistory(h);
        if (h.runs === 0) setManual(true);
        else {
          noteRacePlan('health_read');
          if (h.perWeek >= 3) setLevel('raced');
          else if (h.perWeek < 1) setLevel('starting');
        }
      })
      .catch(() => {
        setHistory(null);
        setManual(true);
      });
    health.getHeartRateDailyMax?.(90)
      .then((d) => setMaxHr(watchMax(d.map((x) => x.max))))
      .catch(() => {});
  }, [health]);

  // Picking a distance moves the race day to its usual length of plan.
  const pickDistance = (d: RaceDistance) => {
    setDistance(d);
    if (dayDiff(raceDate, today) < MIN_WEEKS[d] * 7) setRaceDate(addDays(mondayOf(today), (SUGGESTED_WEEKS[d] - 1) * 7 + 6));
  };
  const moveRace = (days: number) => {
    const next = addDays(raceDate, days);
    if (dayDiff(next, today) < 1 || dayDiff(next, today) > 30 * 7) return;
    setRaceDate(next);
  };
  const toggleDay = (d: number) => {
    setRunDays((cur) => {
      if (cur.includes(d)) {
        if (cur.length <= 2) return cur;
        const next = cur.filter((x) => x !== d);
        if (d === longDay) setLongDay(next[next.length - 1]);
        return next;
      }
      if (cur.length >= 6) return cur;
      return [...cur, d].sort((a, b) => a - b);
    });
  };

  const fromHealth = !manual && !!history && history.runs > 0;
  const input: PlanInput = {
    distance,
    customMi: unit === 'km' ? customMi / 1.609344 : customMi,
    raceDate: hasRace ? raceDate : null,
    weeks,
    today,
    runDays,
    longDay,
    style,
    level,
    baseLongMi: fromHealth ? history!.longestMi : manRuns === 0 ? 0 : manLong,
    easyPaceS: fromHealth ? history!.paceS : manPace,
    restHr: resting?.bpm ?? null,
    maxHr,
    raceName: name,
    unit,
  };
  const built = useMemo(() => buildPlan(input), [JSON.stringify(input)]); // eslint-disable-line react-hooks/exhaustive-deps
  const raceMi = raceMiles(distance, input.customMi);

  const now = {
    source: (fromHealth ? 'health' : 'typed') as 'health' | 'typed',
    runsAWeek: fromHealth ? history!.perWeek : manRuns,
    longest: fromHealth ? history!.longestMi : manRuns === 0 ? 0 : manLong,
    pace: fromHealth ? history!.paceS : manPace,
    weekMi: fromHealth ? history!.weekMi : null,
  };
  const fixes = useMemo(() => fixMenu(input, built, now, (mi) => distText(mi, unit)), [JSON.stringify(input), built]); // eslint-disable-line react-hooks/exhaustive-deps
  const planKey = JSON.stringify(input);
  const stale = !!check && checkedKey !== planKey;

  const runCheck = async (): Promise<PlanCheck | null> => {
    setChecking(true);
    setCheck(null);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    const res = await checkPlan(checkFacts(input, built, now), fixes);
    setChecking(false);
    setCheck(res);
    setCheckedKey(planKey);
    if (res) setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return res;
  };

  // A fix changes the setup; the plan rebuilds with the same rules and is
  // checked again.
  const applyFix = (f: Fix) => {
    noteRaceCheck(check?.id ?? null, `fix:${f.id}`);
    const p = f.patch;
    if (p.distance) {
      setDistance(p.distance);
      if (hasRace && dayDiff(raceDate, today) < MIN_WEEKS[p.distance] * 7) setRaceDate(addDays(mondayOf(today), (SUGGESTED_WEEKS[p.distance] - 1) * 7 + 6));
    }
    if (p.raceDate) setRaceDate(p.raceDate);
    if (p.weeks) setWeeks(p.weeks);
    if (p.style) setStyle(p.style);
    if (p.runDays) setRunDays(p.runDays);
    if (p.level) setLevel(p.level);
    if (p.manual) {
      setManual(true);
      setManRuns(p.manual.runs);
      setManLong(p.manual.long);
      setManPace(p.manual.pace);
    }
    setRecheck((n) => n + 1);
  };
  const [recheck, setRecheck] = useState(0);
  useEffect(() => {
    if (recheck > 0) runCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recheck]);

  const start = async () => {
    // First tap (or the plan changed since): your hound checks it. Nothing
    // waits on a check that's off or fails: the plan just starts.
    let used = check && !stale ? check : null;
    if (checkedKey !== planKey && !checking) {
      const res = await runCheck();
      if (res) return;
      used = null;
    }
    const checkId = used?.id ?? null;
    const red = !!used?.items.some((i) => i.level === 'red');
    const go = async () => {
      setBusy(true);
      try {
        if (!fromHealth) noteRacePlan('manual_base');
        await createPlan(input, built, { baseFrom: fromHealth ? 'health' : 'manual', baseRuns: fromHealth ? history!.perWeek : manRuns, clubId });
        noteRaceCheck(checkId, red ? 'started_red' : 'started');
        onStarted();
      } catch (e) {
        Alert.alert('Couldn’t start it', e instanceof Error ? e.message : 'Try again.');
      } finally {
        setBusy(false);
      }
    };
    const live = cachedRaceState()?.plan;
    if (live && (live.status === 'active' || live.status === 'paused')) {
      Alert.alert('Start a new plan?', 'Your plan for the ' + (live.race_name || RACE_NAME[live.distance]) + ' ends. What you’ve done stays in Move.', [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Start the new one', onPress: go },
      ]);
    } else go();
  };

  const runsWeek = runDays.length;
  const weeksAway = Math.floor(dayDiff(mondayOf(raceDate), mondayOf(today)) / 7) + 1;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.pad}>
        <BackRow label="Back" onBack={onBack} />
      </View>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.h1}>Train for a race</Text>
        {clubName ? <Text style={styles.small}>With {clubName}: everyone in the club sees each other’s weeks.</Text> : null}

        <Text style={styles.label}>THE RACE</Text>
        <View style={styles.chips}>
          {DISTANCES.map((d) => (
            <Chip key={d} styles={styles} on={d === distance} label={SHORT[d]} onPress={() => pickDistance(d)} />
          ))}
        </View>
        {distance === 'custom' && (
          <Stepper styles={styles} colors={colors} label="Distance" value={`${customMi % 1 === 0 ? customMi : customMi.toFixed(1)} ${unit}`}
            onMinus={() => setCustomMi((v) => Math.max(1, Math.round((v - (v > 10 ? 1 : 0.5)) * 2) / 2))}
            onPlus={() => setCustomMi((v) => Math.min(unit === 'km' ? 160 : 100, Math.round((v + (v >= 10 ? 1 : 0.5)) * 2) / 2))} />
        )}
        <View style={styles.chips}>
          <Chip styles={styles} on={hasRace} label="I have a race day" onPress={() => setHasRace(true)} />
          <Chip styles={styles} on={!hasRace} label="No race yet" onPress={() => setHasRace(false)} />
        </View>
        {hasRace ? (
          <View style={styles.card}>
            <Text style={styles.small}>Race day</Text>
            <View style={styles.dateRow}>
              <Pressable onPress={() => moveRace(-7)} style={styles.dateBtn} accessibilityLabel="A week earlier"><Text style={styles.dateBtnText}>«</Text></Pressable>
              <Pressable onPress={() => moveRace(-1)} style={styles.dateBtn} accessibilityLabel="A day earlier"><CaretLeftIcon size={18} color={colors.text} /></Pressable>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={styles.strong}>{dateLabel(raceDate)}</Text>
                <Text style={styles.small}>{weeksAway === 1 ? 'This week' : `${weeksAway} weeks away`}</Text>
              </View>
              <Pressable onPress={() => moveRace(1)} style={styles.dateBtn} accessibilityLabel="A day later"><CaretRightIcon size={18} color={colors.text} /></Pressable>
              <Pressable onPress={() => moveRace(7)} style={styles.dateBtn} accessibilityLabel="A week later"><Text style={styles.dateBtnText}>»</Text></Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.chips}>
            {[6, 8, 12, 16, 20].map((w) => (
              <Chip key={w} styles={styles} on={weeks === w} label={`${w} weeks`} onPress={() => setWeeks(w)} />
            ))}
          </View>
        )}
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Name it (optional): Turkey Trot"
          placeholderTextColor={withAlpha(colors.text, 0.45)}
          maxLength={60}
          style={styles.input}
        />

        <Text style={styles.label}>WHERE YOU ARE</Text>
        {history === undefined ? (
          <ActivityIndicator color={colors.accent} />
        ) : fromHealth ? (
          <View style={styles.card}>
            <Text style={styles.body}>
              From your last 4 weeks in Health: <Text style={styles.bold}>{history!.perWeek} run{history!.perWeek === 1 ? '' : 's'} a week</Text>
              {history!.longestMi ? <>, longest <Text style={styles.bold}>{distText(history!.longestMi, unit)}</Text></> : null}
              {history!.paceS ? <>, easy pace <Text style={styles.bold}>{paceClock(history!.paceS, unit)} /{unit}</Text></> : null}.
            </Text>
            <Pressable onPress={() => setManual(true)} hitSlop={8}>
              <Text style={styles.link}>Not right? Type it in</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.card}>
            {history && history.runs === 0 ? (
              <Text style={styles.small}>
                Health has no runs from the last 4 weeks. Run with a watch, or with Hound’s Record, and the next plan starts from them. For now, tell us:
              </Text>
            ) : history && history.runs > 0 ? (
              <Pressable onPress={() => setManual(false)} hitSlop={8}>
                <Text style={styles.link}>Use Health’s last 4 weeks instead</Text>
              </Pressable>
            ) : (
              <Text style={styles.small}>Tell us where you are now:</Text>
            )}
            <Text style={styles.small}>Runs a week now</Text>
            <View style={styles.chips}>
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <Chip key={n} styles={styles} on={manRuns === n} label={n === 5 ? '5+' : String(n)} onPress={() => setManRuns(n)} />
              ))}
            </View>
            {manRuns > 0 && (
              <>
                <Stepper styles={styles} colors={colors} label="Longest lately" value={distText(manLong, unit)}
                  onMinus={() => setManLong((v) => Math.max(0.5, v - 0.5))} onPlus={() => setManLong((v) => Math.min(26, v + 0.5))} />
                <Stepper styles={styles} colors={colors} label="Easy pace" value={manPace ? `${paceClock(manPace, unit)} /${unit}` : 'Not sure'}
                  onMinus={() => setManPace((v) => Math.max(300, (v ?? 660) - 15))} onPlus={() => setManPace((v) => Math.min(1200, (v ?? 630) + 15))} />
              </>
            )}
          </View>
        )}
        <View style={styles.chips}>
          {LEVELS.map((l) => (
            <Chip key={l.id} styles={styles} on={level === l.id} label={l.label} onPress={() => setLevel(l.id)} />
          ))}
        </View>

        <Text style={styles.label}>YOUR WEEK</Text>
        <View style={styles.days}>
          {DAY_LETTER.map((l, d) => {
            const on = runDays.includes(d);
            return (
              <Pressable key={d} onPress={() => toggleDay(d)} style={[styles.day, on && styles.dayOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={DAY_NAME[d]}>
                <Text style={[styles.dayText, on && { color: '#fff' }]}>{l}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.small}>The long run on</Text>
        <View style={styles.chips}>
          {runDays.map((d) => (
            <Chip key={d} styles={styles} on={longDay === d} label={DAY_NAME[d].slice(0, 3)} onPress={() => setLongDay(d)} />
          ))}
        </View>
        <Text style={styles.small}>{runsWeek} runs a week · the long run on {DAY_NAME[longDay]} · strength on a rest day (Move’s routines)</Text>
        <View style={styles.chips}>
          {STYLES.map((s) => (
            <Chip key={s.id} styles={styles} on={style === s.id} label={s.label} onPress={() => setStyle(s.id)} />
          ))}
        </View>

        <View style={styles.preview}>
          <Text style={{ fontSize: 26 }}>🐕</Text>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.body}>
              <Text style={styles.bold}>
                Your plan: {built.weeks} week{built.weeks === 1 ? '' : 's'}, {runsWeek} {style === 'walk' ? 'walks' : 'runs'} a week.
              </Text>{' '}
              Build from {distText(built.startLongMi, unit)} to {/^(8|11|18)\b/.test(distText(built.peakLongMi, unit)) ? 'an' : 'a'} {distText(built.peakLongMi, unit)} long {style === 'walk' ? 'walk' : 'run'}, then taper. Goal pace about{' '}
              <Text style={styles.bold}>{paceClock(built.goalPaceS, unit)} /{unit}</Text> ({finishClock(built.finishS)} for {distText(raceMi, unit)}).
            </Text>
            {built.hrMax ? (
              <View style={styles.hrRow}>
                <HeartbeatIcon size={14} color={colors.accent} />
                <Text style={styles.small}>Easy runs under {built.hrMax} bpm (your resting {resting?.bpm} · max {maxHr})</Text>
              </View>
            ) : null}
            {built.short && <Text style={[styles.small, { color: colors.amber }]}>A {SHORT[distance]} usually wants {MIN_WEEKS[distance]} weeks or more: this one builds quickly.</Text>}
            <Text style={styles.small}>Every run is Move points, as always. Bones each week you keep, and a medal at the finish.</Text>
          </View>
        </View>
        <PlanCheckCard check={check} checking={checking} stale={stale} houndName={houndName} fixes={fixes} onFix={applyFix} />
      </ScrollView>
      <View style={styles.bottom}>
        <Pressable onPress={start} disabled={busy || checking || history === undefined} style={[styles.primary, (busy || checking || history === undefined) && { opacity: 0.5 }]} accessibilityRole="button">
          <Text style={styles.primaryText}>
            {busy ? 'Starting…' : checking ? 'Checking…' : check && !stale && check.verdict === 'flags' ? 'Start my plan anyway' : 'Start my plan'}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

type Styles = ReturnType<typeof makeStyles>;

function Chip({ styles, on, label, onPress }: { styles: Styles; on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, on && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

function Stepper({ styles, colors, label, value, onMinus, onPlus }: { styles: Styles; colors: Palette; label: string; value: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={styles.stepper}>
      <Text style={[styles.body, { flex: 1 }]}>{label}</Text>
      <Pressable onPress={onMinus} style={styles.dateBtn} accessibilityLabel={`Less ${label}`}><Text style={styles.dateBtnText}>−</Text></Pressable>
      <Text style={[styles.strong, { minWidth: 96, textAlign: 'center' }]}>{value}</Text>
      <Pressable onPress={onPlus} style={styles.dateBtn} accessibilityLabel={`More ${label}`}><Text style={[styles.dateBtnText, { color: colors.text }]}>+</Text></Pressable>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    pad: { paddingHorizontal: 12 },
    scroll: { padding: 16, gap: 10, paddingBottom: 30 },
    h1: { fontFamily: font.headingSemibold, fontSize: 26, color: colors.text },
    label: { fontFamily: font.headingSemibold, fontSize: 12, letterSpacing: 0.8, color: withAlpha(colors.text, 0.6), marginTop: 8 },
    small: { fontSize: 13, color: withAlpha(colors.text, 0.65), lineHeight: 18 },
    body: { fontSize: 15, color: colors.text, lineHeight: 21 },
    bold: { fontFamily: font.headingSemibold, color: colors.text },
    strong: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    link: { fontSize: 14, color: colors.accentActive, fontFamily: font.headingSemibold },
    card: { borderRadius: 16, padding: 12, gap: 8, backgroundColor: colors.surface },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { minHeight: 38, paddingHorizontal: 14, borderRadius: 19, justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.12) },
    chipOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.14) },
    chipText: { fontSize: 14, color: colors.text },
    chipTextOn: { fontFamily: font.headingSemibold, color: colors.accentActive },
    dateRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    dateBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
    dateBtnText: { fontSize: 20, color: colors.text, fontFamily: font.headingSemibold },
    input: { minHeight: 46, borderRadius: 14, paddingHorizontal: 14, fontSize: 15, color: colors.text, backgroundColor: colors.surface },
    days: { flexDirection: 'row', gap: 6 },
    day: { flex: 1, aspectRatio: 1, maxWidth: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.12) },
    dayOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    dayText: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    preview: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderRadius: 16, padding: 12, marginTop: 6, backgroundColor: withAlpha(colors.accent, 0.12) },
    hrRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    bottom: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    primary: { minHeight: 56, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 17 },
  });
}
