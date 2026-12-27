import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckIcon, LinkIcon, MinusIcon, PencilSimpleIcon, PersonSimpleRunIcon, PlusIcon, WatchIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { appLabel } from '../health/dedupeWorkouts';
import { distanceUnit, fromUnit, toUnit } from '../units/distance';
import { dayDiff, distText, paceClock } from './plan';
import { getLinkable, linkWorkouts, markDay, noteRacePlan, setCoachWorkout, unlinkWorkout, type DayRun, type LinkableRun, type PlanDay } from './trainApi';
import { shortDay } from './trainView';

// The ways a plan's day gets done (Steve, Dec 2026: "do I have a way to link
// a workout or manually check off that I did it and log the miles ... Start
// with Hound, Link from watch/wearable, Manually add"): Start with Hound
// (Record, coached; only on the day), Link a workout (a synced walk, run or
// hike of that week that didn't tick it by itself, race_plan_linkable /
// _link_runs: one or several, which add up; a done day takes more, DayRuns)
// and Add by hand (the distance and time, race_plan_mark; the 100-mile
// challenge's Add miles look). A watch's run still ticks the day by itself
// when it syncs; Link is for one that didn't (a bit short, or another day).

export function DoneWays({
  w,
  today,
  onRecord,
  compact = false,
}: {
  w: PlanDay;
  today: string;
  onRecord: () => void;
  // Smaller buttons, for inside a day's row.
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [linkOpen, setLinkOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  if (w.done) return null;
  const onDay = w.day === today;
  const past = dayDiff(w.day, today) < 0;
  const run = w.kind !== 'strength';
  if (!onDay && !past) return null;
  return (
    <View style={{ gap: 8 }}>
      {onDay && run && (
        <Pressable
          onPress={async () => {
            noteRacePlan('start_hound');
            await setCoachWorkout(w);
            onRecord();
          }}
          style={[styles.primary, compact && styles.compact]}
          accessibilityRole="button"
        >
          <PersonSimpleRunIcon size={18} color="#fff" weight="bold" />
          <Text style={styles.primaryText}>Start with Hound</Text>
        </Pressable>
      )}
      <View style={styles.two}>
        {run && (
          <Pressable onPress={() => setLinkOpen(true)} style={[styles.secondary, compact && styles.compact]} accessibilityRole="button">
            <WatchIcon size={16} color={colors.accentActive} weight="bold" />
            <Text style={styles.secondaryText}>Link a workout</Text>
          </Pressable>
        )}
        <Pressable onPress={() => setAddOpen(true)} style={[styles.secondary, compact && styles.compact]} accessibilityRole="button">
          <PencilSimpleIcon size={16} color={colors.accentActive} weight="bold" />
          <Text style={styles.secondaryText}>{run ? 'Add by hand' : 'Mark it done'}</Text>
        </Pressable>
      </View>
      {linkOpen && <LinkSheet w={w} today={today} onClose={() => setLinkOpen(false)} />}
      {addOpen && <AddSheet w={w} today={today} onClose={() => setAddOpen(false)} />}
    </View>
  );
}

// Pick one run or several (Steve, Dec 2026: "link multiple runs to one
// training day"): they add up, so a long run done in two, or a run and the
// walk home, makes the day. On a day that's done, it adds to what's there.
function LinkSheet({ w, today, onClose }: { w: PlanDay; today: string; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const unit = distanceUnit();
  const [runs, setRuns] = useState<LinkableRun[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getLinkable(w.id).then(setRuns).catch((e) => setProblem(e instanceof Error ? e.message : 'Couldn’t load them.'));
  }, [w.id]);
  const have = w.done ? (w.done_mi ?? 0) : 0;
  const pickedMi = (runs ?? []).filter((r) => picked.includes(r.sourceId)).reduce((a, r) => a + r.miles, 0);
  const total = have + pickedMi;
  const need = w.miles * (w.kind === 'race' ? 0.9 : w.kind === 'intervals' || w.kind === 'tempo' ? 0.6 : 0.8);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const link = async () => {
    if (picked.length === 0) return;
    setBusy(true);
    try {
      await linkWorkouts(w.id, picked);
      onClose();
    } catch (e) {
      Alert.alert('Couldn’t link them', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.sheetHead}>
          <LinkIcon size={18} color={colors.accentActive} weight="bold" />
          <Text style={[styles.h2, { flex: 1 }]}>{w.done ? 'Link another run' : 'Link a workout'}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close"><XIcon size={20} color={colors.text} /></Pressable>
        </View>
        <Text style={styles.small}>
          {w.done
            ? `${w.title}: ${exact(have, unit)} so far. Pick the other runs that were part of it.`
            : `For ${w.title.toLowerCase()}. Pick one run, or a few that add up (a run in two, or with the walk home).`}
        </Text>
        <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 8, paddingVertical: 8 }}>
          {problem ? <Text style={[styles.small, { color: colors.amber }]}>{problem}</Text> : null}
          {runs === null && !problem ? <ActivityIndicator color={colors.accent} /> : null}
          {runs && runs.length === 0 && (
            <Text style={styles.body}>No other walks, runs or hikes from this week. Once one syncs from your watch or Health, it shows here{w.done ? '.' : ', or Add it by hand.'}</Text>
          )}
          {runs?.map((r) => {
            const on = picked.includes(r.sourceId);
            return (
              <Pressable key={r.sourceId} onPress={() => toggle(r.sourceId)} disabled={busy} style={[styles.runRow, on && styles.runRowOn]}
                accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                <View style={[styles.check, on && styles.checkOn]}>{on ? <CheckIcon size={14} color="#fff" weight="bold" /> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>{exact(r.miles, unit)} · {r.name}</Text>
                  <Text style={styles.small}>{runLine(r, today, unit)}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
        {picked.length > 0 && (
          <Text style={[styles.small, total >= need && { color: colors.green }]}>
            {w.done ? 'The day’s total' : 'Together'}: {exact(total, unit)}
            {!w.done && (total >= need ? ' · enough for this day' : ` · this day asks for ${distText(need, unit)}`)}
          </Text>
        )}
        <Pressable onPress={link} disabled={picked.length === 0 || busy} style={[styles.primary, (picked.length === 0 || busy) && { opacity: 0.5 }]} accessibilityRole="button">
          <Text style={styles.primaryText}>
            {busy ? 'Linking…' : picked.length > 1 ? `Link ${picked.length} runs` : picked.length === 1 ? 'Link it' : 'Pick a run'}
          </Text>
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}

// Runs to two places, so 0.6 + 0.5 reads as it adds up.
const exact = (mi: number, unit: 'mi' | 'km') => `${toUnit(mi, unit).toFixed(2)} ${unit}`;

function runLine(r: { day: string; occurredAt: string | null; minutes?: number; miles: number; app: string | null }, today: string, unit: 'mi' | 'km'): string {
  const time = r.occurredAt ? ` · ${new Date(r.occurredAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : '';
  const pace = r.minutes && r.miles > 0 ? ` · ${r.minutes} min · ${paceClock((r.minutes * 60) / r.miles, unit)} /${unit}` : '';
  return `${shortDay(r.day, today)}${time}${pace}${appLabel(r.app) ? ` · ${appLabel(r.app)}` : ''}`;
}

// A done day's runs, each with ✕ to take it off (it was the wrong day), and
// Link another run. Nothing for a day typed in, a strength day or the race.
export function DayRuns({ w, today }: { w: PlanDay; today: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const unit = distanceUnit();
  const [linkOpen, setLinkOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  if (!w.done || w.kind === 'strength' || w.kind === 'race' || w.done_source === 'hand') return null;
  const unlink = (r: DayRun) => {
    const last = w.runs.length <= 1;
    Alert.alert(
      'Take this run off?',
      last
        ? `${exact(r.miles, unit)} · ${r.name}. ${w.title} won’t be done any more, and Hound won’t put this run back by itself. You can link it to another day.`
        : `${exact(r.miles, unit)} · ${r.name}. The day keeps its other runs. You can link this one to another day.`,
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Take it off',
          style: 'destructive',
          onPress: async () => {
            setBusy(r.sourceId);
            try {
              await unlinkWorkout(w.id, r.sourceId);
            } catch (e) {
              Alert.alert('Couldn’t take it off', e instanceof Error ? e.message : 'Try again.');
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  };
  return (
    <View style={{ gap: 6 }}>
      {w.runs.length > 1 && <Text style={styles.tiny}>{w.runs.length} RUNS · {exact(w.done_mi ?? 0, unit)}</Text>}
      {w.runs.map((r) => (
        <View key={r.sourceId} style={[styles.runRow, styles.runRowSmall, busy === r.sourceId && { opacity: 0.5 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.strongSmall}>{exact(r.miles, unit)} · {r.name}</Text>
            <Text style={styles.small}>{runLine({ ...r, minutes: r.seconds ? Math.round(r.seconds / 60) : 0 }, today, unit)}</Text>
          </View>
          <Pressable onPress={() => unlink(r)} disabled={!!busy} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Take ${r.name} off this day`}>
            <XIcon size={16} color={withAlpha(colors.text, 0.55)} />
          </Pressable>
        </View>
      ))}
      <Pressable onPress={() => setLinkOpen(true)} style={[styles.secondary, styles.compact, { flex: 0 }]} accessibilityRole="button">
        <PlusIcon size={16} color={colors.accentActive} weight="bold" />
        <Text style={styles.secondaryText}>Link another run</Text>
      </Pressable>
      {linkOpen && <LinkSheet w={w} today={today} onClose={() => setLinkOpen(false)} />}
    </View>
  );
}

const QUICK_MI = [1, 2, 3.1, 5, 6.2];
const QUICK_KM = [2, 5, 8, 10];
const round2 = (n: number) => Math.round(n * 100) / 100;
const numText = (n: number) => (n % 1 === 0 ? String(n) : n.toFixed(n * 10 % 1 === 0 ? 1 : 2));

function AddSheet({ w, today, onClose }: { w: PlanDay; today: string; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const unit = distanceUnit();
  const run = w.kind !== 'strength';
  const [text, setText] = useState(run ? numText(round2(toUnit(w.miles, unit))) : '');
  const [minutes, setMinutes] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const typed = Number(text.replace(',', '.'));
  const miles = Number.isFinite(typed) ? fromUnit(typed, unit) : NaN;
  const mins = parseInt(minutes, 10);
  const valid = !run || (Number.isFinite(miles) && miles > 0 && mins > 0);
  const nudge = (step: number) => {
    const cur = Number.isFinite(typed) ? typed : 0;
    const next = Math.max(0, round2(cur + step));
    setText(next > 0 ? numText(next) : '');
  };
  const save = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await markDay(w.id, true, run ? miles : undefined, run ? mins : undefined);
      onClose();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'That didn’t go through. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.sheetHead}>
          <PencilSimpleIcon size={18} color={colors.accentActive} weight="bold" />
          <Text style={[styles.h2, { flex: 1 }]}>{run ? 'Add it by hand' : 'Mark it done'}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close"><XIcon size={20} color={colors.text} /></Pressable>
        </View>
        <Text style={styles.small}>
          {w.title} · {shortDay(w.day, today)}
          {run ? '. No watch, or it didn’t sync: how far, and how long it took.' : '. A strength routine or the gym, done.'}
        </Text>
        {run && (
          <>
            <View style={styles.bigRow}>
              <Pressable onPress={() => nudge(-0.5)} style={styles.round} accessibilityLabel="Less"><MinusIcon size={20} color={colors.text} weight="bold" /></Pressable>
              <View style={{ alignItems: 'center', flex: 1 }}>
                <TextInput value={text} onChangeText={setText} keyboardType="decimal-pad" style={styles.big} placeholder="0" placeholderTextColor={withAlpha(colors.text, 0.3)} accessibilityLabel={`Distance in ${unit}`} />
                <Text style={styles.small}>{unit === 'km' ? 'kilometres' : 'miles'}</Text>
              </View>
              <Pressable onPress={() => nudge(0.5)} style={styles.round} accessibilityLabel="More"><PlusIcon size={20} color={colors.text} weight="bold" /></Pressable>
            </View>
            <View style={styles.quick}>
              {(unit === 'km' ? QUICK_KM : QUICK_MI).map((q) => (
                <Pressable key={q} onPress={() => setText(numText(q))} style={styles.quickChip} accessibilityRole="button">
                  <Text style={styles.quickText}>{q === 3.1 ? '5K' : q === 6.2 ? '10K' : `${q}`}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.minRow}>
              <Text style={[styles.body, { flex: 1 }]}>Minutes it took</Text>
              <TextInput value={minutes} onChangeText={setMinutes} keyboardType="number-pad" style={styles.minInput} placeholder="30" placeholderTextColor={withAlpha(colors.text, 0.3)} accessibilityLabel="Minutes" />
            </View>
            {valid && mins > 0 ? <Text style={styles.small}>{paceClock((mins * 60) / miles, unit)} /{unit}</Text> : null}
          </>
        )}
        {problem ? <Text style={[styles.small, { color: colors.amber }]}>{problem}</Text> : null}
        <Pressable onPress={save} disabled={!valid || busy} style={[styles.primary, (!valid || busy) && { opacity: 0.5 }]} accessibilityRole="button">
          <Text style={styles.primaryText}>{busy ? 'Saving…' : run ? 'Add it' : 'Mark it done'}</Text>
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    two: { flexDirection: 'row', gap: 8 },
    primary: { flexDirection: 'row', gap: 8, minHeight: 50, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 16 },
    secondary: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 44, borderRadius: 14, paddingHorizontal: 8, backgroundColor: withAlpha(colors.accent, 0.16), alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: colors.accentActive, fontFamily: font.headingSemibold, fontSize: 14 },
    compact: { minHeight: 40 },
    scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, gap: 10 },
    sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    h2: { fontFamily: font.headingSemibold, fontSize: 19, color: colors.text },
    strong: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    body: { fontSize: 15, color: colors.text, lineHeight: 20 },
    small: { fontSize: 13, color: withAlpha(colors.text, 0.65), lineHeight: 18 },
    runRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 12, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: 'transparent' },
    runRowOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.1) },
    runRowSmall: { paddingVertical: 8, borderRadius: 12 },
    check: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: withAlpha(colors.text, 0.35), alignItems: 'center', justifyContent: 'center' },
    checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    strongSmall: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    tiny: { fontSize: 11, letterSpacing: 0.6, color: withAlpha(colors.text, 0.55), fontFamily: font.headingSemibold },
    bigRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
    round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
    big: { fontFamily: font.headingSemibold, fontSize: 44, color: colors.text, textAlign: 'center', minWidth: 120, padding: 0 },
    quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
    quickChip: { minWidth: 52, minHeight: 36, borderRadius: 18, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
    quickText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    minRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 12, backgroundColor: colors.surface },
    minInput: { width: 96, minHeight: 40, borderRadius: 10, paddingHorizontal: 10, fontSize: 18, fontFamily: font.headingSemibold, color: colors.text, textAlign: 'center', backgroundColor: withAlpha(colors.text, 0.06) },
  });
}
