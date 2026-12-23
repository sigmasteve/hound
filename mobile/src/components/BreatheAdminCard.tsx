import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getBreathOverview, setBreathConfig, type BreathOverview } from '../breathe/breatheApi';
import { fmtHold, levelName } from '../breathe/patterns';

const PLACE: Record<string, string> = {
  move: 'Move → Start a session',
  ring: 'The Move ring',
  fast: 'Deep in a fast',
  streak: 'The Hound streak',
  record: 'After a recording',
};

// The numbers Admin can change, in the order shown.
const NUMBERS: [string, string][] = [
  ['first_bones', "Bones for the day's first session"],
  ['unlock_after', 'Sessions to open the next level'],
  ['min_seconds', 'Seconds for a session to count'],
  ['cap_exhale', 'Exhale holds: longest hold (s)'],
  ['cap_walk', 'Walking holds: longest hold (s)'],
  ['cap_long', 'Long holds: longest hold (s)'],
  ['cap_ladder', 'Hold ladder: longest hold (s)'],
  ['nose_min', 'Nose only: minutes on a run or ride'],
];

// Admin → Overview → Fitness → Breathe (0469): who breathes, each level,
// the holds against their caps, the safety sheet, and the numbers.
export function BreatheAdminCard({ onLoaded }: { onLoaded?: (d: BreathOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<BreathOverview | null | undefined>(undefined);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  const load = useCallback(() => {
    getBreathOverview()
      .then((d) => {
        setData(d);
        setEdit(Object.fromEntries(NUMBERS.map(([k]) => [k, String(d.config[k] ?? '')])));
        onLoadedRef.current?.(d);
      })
      .catch(() => setData(null));
  }, []);
  useFocusEffect(load);

  const save = async (patch: Record<string, number | boolean>) => {
    setSaving(true);
    try {
      await setBreathConfig(patch);
      load();
    } catch (e) {
      Alert.alert('Not saved', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };
  const changed = data ? NUMBERS.filter(([k]) => edit[k] !== String(data.config[k] ?? '')) : [];

  const rows: [string, string][] = data
    ? [
        ['Breathed this week', `${data.people7d} people · ${data.sessions7d} sessions · ${data.minutes7d.toLocaleString()} min`],
        ['Last 30 days / ever', `${data.people30d} / ${data.tried} people · ${data.cardioPeople} tried Cardio`],
        ['Stopped or too short, this week', String(data.stopped7d)],
        ['Bones paid this week', data.bones7d.toLocaleString()],
        ['Safety sheet ticked', `Level 2: ${data.safety['2'] ?? 0} · Level 4: ${data.safety['4'] ?? 0} · Level 5: ${data.safety['5'] ?? 0}`],
      ]
    : [];
  const places = data ? Object.entries(data.places).sort((a, b) => b[1] - a[1]) : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Breathe</Text>
      <Text style={styles.footNote}>
        Calm (5 levels) and Cardio (nose only, then holds that count up and stop at each level's cap). No Move points: calm minutes, Bones for the day's first and the Hound streak.
        Test accounts left out.
      </Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.loadError}>Run 0469_breathe.sql to see these numbers.</Text>
      ) : (
        <>
          <View style={[styles.row, { flexDirection: 'row', alignItems: 'center' }]}>
            <Text style={[styles.value, { flex: 1 }]}>Breathe is open</Text>
            <Switch
              value={data.config.enabled === true}
              disabled={saving}
              onValueChange={(v) => save({ enabled: v })}
              trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
            />
          </View>
          {rows.map(([label, value]) => (
            <View key={label} style={styles.row}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.value}>{value}</Text>
            </View>
          ))}
          {(['calm', 'cardio'] as const).map((track) => (
            <View key={track} style={styles.row}>
              <Text style={styles.label}>{track === 'calm' ? 'Calm' : 'Cardio'}, each level, last 30 days</Text>
              {data.levels
                .filter((l) => l.track === track)
                .map((l) => (
                  <Text key={l.level} style={styles.line}>
                    {l.level}. {levelName(track, l.level)}: {l.sessions30d} · {l.people} people ever
                    {l.avgMin != null ? ` · ${l.avgMin} min` : ''}
                    {l.avgBestHold != null ? ` · best hold ${fmtHold(l.avgBestHold)} on average` : ''}
                    {l.atCap > 0 ? ` · ${l.atCap} at the cap` : ''}
                  </Text>
                ))}
            </View>
          ))}
          <View style={styles.row}>
            <Text style={styles.label}>Where they start, last 30 days</Text>
            {places.length === 0 ? (
              <Text style={styles.value}>Nothing yet</Text>
            ) : (
              places.map(([p, n]) => (
                <Text key={p} style={styles.line}>
                  {PLACE[p] ?? p}: {n}
                </Text>
              ))
            )}
          </View>
          <View style={[styles.row, { gap: 8 }]}>
            <Text style={styles.label}>The numbers</Text>
            {NUMBERS.map(([k, label]) => (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.line, { flex: 1 }]}>{label}</Text>
                <TextInput
                  value={edit[k] ?? ''}
                  onChangeText={(v) => setEdit((e) => ({ ...e, [k]: v }))}
                  keyboardType="number-pad"
                  style={styles.input}
                  accessibilityLabel={label}
                />
              </View>
            ))}
            <Pressable
              onPress={() => save(Object.fromEntries(changed.map(([k]) => [k, Number(edit[k])])))}
              disabled={saving || changed.length === 0}
              style={[styles.save, (saving || changed.length === 0) && { opacity: 0.4 }]}
              accessibilityRole="button"
            >
              <Text style={styles.saveText}>{saving ? 'Saving…' : 'Save'}</Text>
            </Pressable>
          </View>
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    row: { gap: 4, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    line: { fontSize: 13.5, color: colors.text },
    input: {
      width: 70,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.15),
      paddingHorizontal: 10,
      paddingVertical: 7,
      color: colors.text,
      fontSize: 15,
    },
    save: { alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.accent },
    saveText: { color: '#fff', fontFamily: font.headingSemibold },
  });
}
