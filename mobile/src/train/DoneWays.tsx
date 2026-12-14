import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinkIcon, MinusIcon, PencilSimpleIcon, PersonSimpleRunIcon, PlusIcon, WatchIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { appLabel } from '../health/dedupeWorkouts';
import { distanceUnit, fromUnit, toUnit } from '../units/distance';
import { dayDiff, paceClock } from './plan';
import { getLinkable, linkWorkout, markDay, noteRacePlan, setCoachWorkout, type LinkableRun, type PlanDay } from './trainApi';
import { shortDay } from './trainView';

// The ways a plan's day gets done (Steve, Dec 2026: "do I have a way to link
// a workout or manually check off that I did it and log the miles ... Start
// with Hound, Link from watch/wearable, Manually add"): Start with Hound
// (Record, coached; only on the day), Link a workout (a synced walk, run or
// hike of that week that didn't tick it by itself, race_plan_linkable / _link)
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

function LinkSheet({ w, today, onClose }: { w: PlanDay; today: string; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const unit = distanceUnit();
  const [runs, setRuns] = useState<LinkableRun[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    getLinkable(w.id).then(setRuns).catch((e) => setProblem(e instanceof Error ? e.message : 'Couldn’t load them.'));
  }, [w.id]);
  const link = async (r: LinkableRun) => {
    setBusy(r.sourceId);
    try {
      await linkWorkout(w.id, r.sourceId);
      onClose();
    } catch (e) {
      Alert.alert('Couldn’t link it', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.sheetHead}>
          <LinkIcon size={18} color={colors.accentActive} weight="bold" />
          <Text style={[styles.h2, { flex: 1 }]}>Link a workout</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close"><XIcon size={20} color={colors.text} /></Pressable>
        </View>
        <Text style={styles.small}>
          For {w.title.toLowerCase()}. Runs from your watch tick the day by themselves when they sync; pick one that didn’t (a bit short, or another day this week).
        </Text>
        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8, paddingVertical: 8 }}>
          {problem ? <Text style={[styles.small, { color: colors.amber }]}>{problem}</Text> : null}
          {runs === null && !problem ? <ActivityIndicator color={colors.accent} /> : null}
          {runs && runs.length === 0 && (
            <Text style={styles.body}>No walks, runs or hikes from this week yet. Once one syncs from your watch or Health, it shows here, or Add it by hand.</Text>
          )}
          {runs?.map((r) => (
            <Pressable key={r.sourceId} onPress={() => link(r)} disabled={!!busy} style={[styles.runRow, busy === r.sourceId && { opacity: 0.6 }]} accessibilityRole="button">
              <View style={{ flex: 1 }}>
                <Text style={styles.strong}>{toUnit(r.miles, unit).toFixed(2)} {unit} · {r.name}</Text>
                <Text style={styles.small}>
                  {shortDay(r.day, today)} · {new Date(r.occurredAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                  {r.minutes ? ` · ${r.minutes} min · ${paceClock((r.minutes * 60) / r.miles, unit)} /${unit}` : ''}
                  {appLabel(r.app) ? ` · ${appLabel(r.app)}` : ''}
                </Text>
              </View>
              <Text style={styles.linkText}>{busy === r.sourceId ? '…' : 'Link'}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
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
    runRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 12, backgroundColor: colors.surface },
    linkText: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.accentActive },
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
