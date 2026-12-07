import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckIcon, MinusIcon, PersonSimpleRunIcon, PersonSimpleWalkIcon, PlusIcon, XIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { fromUnit, toUnit, unitLong, useDistanceUnit } from '../units/distance';
import {
  addHandMiles,
  handMilesDays,
  MILES_ACTIVITIES,
  milesText,
  removeHandMiles,
  updateHandMiles,
  type HandMilesEntry,
  type HandMilesState,
  type MilesActivity,
} from '../challenges/handMilesApi';

// Add miles by hand (0304), in a miles challenge whose creator allows it,
// or change one you added (Steve: "super easy and clean to set miles and
// modify if required"). Three choices and one button: walk, jog or run;
// the day (today back to the challenge's first day, so days away from
// Hound can be caught up); the miles, typed big, nudged with − / + by half
// a mile, or a quick pick (1, 2, 5K, 5, 10K). Up to the creator's cap a
// day; the day's room shows. Editing an entry opens the same sheet filled
// in, with Save and Delete.

// The quick amounts, in the person's unit (0351): 5K and 10K either way.
const QUICK = [1, 2, 3.1, 5, 6.2];
const QUICK_KM = [2, 5, 8, 10];
const STEP = 0.5;

function keyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dayChip(key: string, today: string): { top: string; bottom: string } {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const [ty, tm, td] = today.split('-').map(Number);
  const yd = new Date(ty, tm - 1, td - 1);
  const top = key === today ? 'Today' : key === keyOf(yd) ? 'Yesterday' : date.toLocaleDateString(undefined, { weekday: 'short' });
  return { top, bottom: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) };
}
const round2 = (n: number) => Math.round(n * 100) / 100;

export function AddMilesSheet({
  visible,
  challengeId,
  state,
  editing,
  onClose,
  onChanged,
}: {
  visible: boolean;
  challengeId: string;
  state: HandMilesState;
  // An entry to change; leave out to add a new one.
  editing?: HandMilesEntry | null;
  onClose: () => void;
  onChanged: (s: HandMilesState) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const days = useMemo(() => handMilesDays(state), [state]);
  // Typed and shown in the person's unit (0351); saved in miles.
  const u = useDistanceUnit();
  const km = u === 'km';
  const d = (mi: number) => milesText(toUnit(mi, u));
  const today = state.lastDay;
  const [activity, setActivity] = useState<MilesActivity>('walk');
  const [day, setDay] = useState(today);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ miles: number; day: string; activity: MilesActivity; saved: boolean } | null>(null);

  useEffect(() => {
    if (!visible) return;
    setDay(editing?.day ?? today);
    setActivity(editing?.activity ?? 'walk');
    setText(editing ? d(editing.miles) : '');
    setError(null);
    setDone(null);
  }, [visible, today, editing]);

  const cap = state.cap ?? 0;
  // The day's room, not counting the entry being changed.
  const used = (state.byDay[day] ?? 0) - (editing && editing.day === day ? editing.miles : 0);
  const room = Math.max(0, round2(cap - used));
  const typed = Number(text.replace(',', '.'));
  const miles = Number.isFinite(typed) ? fromUnit(typed, u) : NaN;
  // A little give, so typing back the room shown (rounded) still fits.
  const valid = text !== '' && Number.isFinite(miles) && miles > 0 && miles <= room + 0.005;
  const keep = round2(Math.min(miles, room));
  const unchanged = !!editing && editing.day === day && editing.activity === activity && keep === editing.miles;

  const nudge = (step: number) => {
    const cur = Number.isFinite(typed) && text !== '' ? typed : 0;
    const top = toUnit(room || cap, u);
    const next = Math.max(0, Math.min(top, round2(cur + step)));
    setText(next > 0 ? milesText(next) : '');
  };

  const save = async () => {
    if (!valid || busy || unchanged) return;
    setBusy(true);
    setError(null);
    try {
      const next = editing
        ? await updateHandMiles(editing.id, day, activity, keep)
        : await addHandMiles(challengeId, day, activity, keep);
      onChanged(next);
      setDone({ miles, day, activity, saved: !!editing });
      setText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t go through. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    if (!editing) return;
    Alert.alert(`Delete ${d(editing.miles)} ${u}?`, 'They come off the board.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          removeHandMiles(editing.id)
            .then((s) => {
              onChanged(s);
              onClose();
            })
            .catch((e) => setError(e instanceof Error ? e.message : 'That didn’t go through.'))
            .finally(() => setBusy(false));
        },
      },
    ]);
  };

  const ActIcon = (a: MilesActivity, on: boolean) =>
    a === 'walk' ? (
      <PersonSimpleWalkIcon size={22} color={on ? colors.green : withAlpha(colors.text, 0.7)} weight={on ? 'fill' : 'regular'} />
    ) : (
      <PersonSimpleRunIcon size={a === 'run' ? 24 : 21} color={on ? colors.green : withAlpha(colors.text, 0.7)} weight={on ? 'fill' : 'regular'} />
    );
  const when = (k: string) => {
    const c = dayChip(k, today);
    return c.top === 'Today' || c.top === 'Yesterday' ? c.top : `${c.top}, ${c.bottom}`;
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Text style={styles.title}>{editing ? (km ? 'Change distance' : 'Change miles') : km ? 'Add distance' : 'Add miles'}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <XIcon size={20} color={withAlpha(colors.text, 0.65)} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {done ? (
            <View style={styles.doneCard}>
              <View style={styles.doneTick}>
                <CheckIcon size={26} color={colors.green} weight="bold" />
              </View>
              <Text style={styles.doneTitle}>
                {d(done.miles)} {u} {MILES_ACTIVITIES.find((a) => a.id === done.activity)?.label.toLowerCase()} {done.saved ? 'saved' : 'added'}
              </Text>
              <Text style={styles.doneNote}>{when(done.day)} · on the board now. Tap it under Your {km ? 'distance' : 'miles'} by hand to change it.</Text>
              <View style={styles.row}>
                {!done.saved && (
                  <Pressable onPress={() => setDone(null)} style={styles.ghost} accessibilityRole="button">
                    <Text style={styles.ghostText}>Add more</Text>
                  </Pressable>
                )}
                <Pressable onPress={onClose} style={[styles.ghost, styles.ghostOn]} accessibilityRole="button">
                  <Text style={[styles.ghostText, { color: '#fff' }]}>Done</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <View style={styles.milesBox}>
                <Pressable onPress={() => nudge(-STEP)} style={styles.step} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Half a ${unitLong(1, u)} less`}>
                  <MinusIcon size={20} color={colors.text} weight="bold" />
                </Pressable>
                <View style={styles.milesMid}>
                  <TextInput
                    value={text}
                    onChangeText={(t) => setText(t.replace(/[^0-9.,]/g, ''))}
                    placeholder="0"
                    placeholderTextColor={withAlpha(colors.text, 0.3)}
                    keyboardType="decimal-pad"
                    style={styles.milesInput}
                    accessibilityLabel={km ? 'Kilometres' : 'Miles'}
                    maxLength={5}
                    selectTextOnFocus
                  />
                  <Text style={styles.milesUnit}>{unitLong(undefined, u)}</Text>
                </View>
                <Pressable onPress={() => nudge(STEP)} style={styles.step} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Half a ${unitLong(1, u)} more`}>
                  <PlusIcon size={20} color={colors.text} weight="bold" />
                </Pressable>
              </View>
              <View style={styles.quickRow}>
                {(km ? QUICK_KM : QUICK).filter((q) => q <= Math.max(toUnit(room, u), 1)).map((q) => (
                  <Pressable key={q} onPress={() => setText(milesText(q))} style={[styles.quick, round2(typed) === q && styles.quickOn]} accessibilityRole="button">
                    <Text style={styles.quickText}>
                      {km ? (q === 5 ? '5K' : q === 10 ? '10K' : `${q} km`) : q === 3.1 ? '5K' : q === 6.2 ? '10K' : `${q} mi`}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.row}>
                {MILES_ACTIVITIES.map((a) => (
                  <Pressable
                    key={a.id}
                    onPress={() => setActivity(a.id)}
                    style={[styles.act, activity === a.id && styles.actOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: activity === a.id }}
                  >
                    {ActIcon(a.id, activity === a.id)}
                    <Text style={[styles.actText, activity === a.id && { color: colors.text }]}>{a.label}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.dayHead}>
                <Text style={styles.label}>Day</Text>
                <Text style={styles.room}>{room > 0 ? `room for ${d(room)} ${u}` : 'this day is full'}</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
                {days.map((k) => {
                  const c = dayChip(k, today);
                  const on = k === day;
                  const has = (state.byDay[k] ?? 0) > 0;
                  return (
                    <Pressable
                      key={k}
                      onPress={() => setDay(k)}
                      style={[styles.day, on && styles.dayOn]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${c.top} ${c.bottom}${has ? `, ${d(state.byDay[k])} ${unitLong(undefined, u)} added` : ''}`}
                    >
                      <Text style={[styles.dayTop, on && { color: colors.text }]}>{c.top}</Text>
                      <Text style={styles.dayBottom}>{c.bottom}</Text>
                      {has && <View style={styles.dayDot} />}
                    </Pressable>
                  );
                })}
              </ScrollView>

              {text !== '' && Number.isFinite(miles) && miles > room + 0.005 && <Text style={styles.error}>That&rsquo;s more than this day has room for ({d(room)} {u}).</Text>}
              {error && <Text style={styles.error}>{error}</Text>}
              <Pressable onPress={save} disabled={!valid || busy || unchanged} style={[styles.primary, (!valid || busy || unchanged) && { opacity: 0.45 }]} accessibilityRole="button">
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryText}>
                    {editing ? (unchanged ? 'No changes' : 'Save') : valid ? `Add ${milesText(typed)} ${u} · ${when(day)}` : km ? 'Add distance' : 'Add miles'}
                  </Text>
                )}
              </Pressable>
              {editing && (
                <Pressable onPress={remove} disabled={busy} style={styles.delete} accessibilityRole="button">
                  <Text style={styles.deleteText}>Delete this entry</Text>
                </Pressable>
              )}
              <Text style={styles.note}>
                Your phone&rsquo;s {km ? 'distance counts' : 'miles count'} on {km ? 'its' : 'their'} own. Add what it missed: a walk without your phone, a treadmill. Up to {d(cap)} {u} a day by hand.
              </Text>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6 },
    title: { fontFamily: font.headingSemibold, fontSize: 22, color: colors.text },
    body: { paddingHorizontal: 20, paddingBottom: 32, gap: 12 },
    label: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    row: { flexDirection: 'row', gap: 10 },
    milesBox: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
    step: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
    milesMid: { flex: 1, alignItems: 'center', paddingVertical: 4, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: withAlpha(colors.text, 0.12) },
    milesInput: { minWidth: 120, textAlign: 'center', fontFamily: font.headingSemibold, fontSize: 48, color: colors.text, paddingVertical: 2 },
    milesUnit: { fontSize: 13, color: withAlpha(colors.text, 0.55), marginTop: -4, marginBottom: 6 },
    quickRow: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 8 },
    quick: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), backgroundColor: colors.surface },
    quickOn: { borderColor: colors.green, backgroundColor: withAlpha(colors.green, 0.14) },
    quickText: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    act: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 11, borderRadius: 14, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), backgroundColor: colors.surface },
    actOn: { borderWidth: 2, borderColor: colors.green, backgroundColor: withAlpha(colors.green, 0.14) },
    actText: { fontFamily: font.headingSemibold, fontSize: 14, color: withAlpha(colors.text, 0.7) },
    dayHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4 },
    room: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    day: { width: 70, alignItems: 'center', paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), backgroundColor: colors.surface },
    dayOn: { borderWidth: 2, borderColor: colors.green, backgroundColor: withAlpha(colors.green, 0.14) },
    dayTop: { fontFamily: font.headingSemibold, fontSize: 13, color: withAlpha(colors.text, 0.75) },
    dayBottom: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    dayDot: { position: 'absolute', top: 6, right: 8, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.green },
    primary: { marginTop: 8, backgroundColor: colors.green, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
    primaryText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 16 },
    delete: { alignItems: 'center', paddingVertical: 10 },
    deleteText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.amber },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6), textAlign: 'center' },
    error: { fontSize: 13, color: colors.amber },
    doneCard: { alignItems: 'center', gap: 8, paddingVertical: 24 },
    doneTick: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.green, 0.16) },
    doneTitle: { fontFamily: font.headingSemibold, fontSize: 19, color: colors.text, textAlign: 'center' },
    doneNote: { fontSize: 13.5, color: withAlpha(colors.text, 0.65), textAlign: 'center' },
    ghost: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.07) },
    ghostOn: { backgroundColor: colors.green },
    ghostText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
  });
}
