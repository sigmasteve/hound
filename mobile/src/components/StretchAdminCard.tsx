import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getStretchOverview, setStretchConfig, type StretchOverview } from '../move/stretchApi';
import { STRETCH_OPEN, routineById } from '../move/move';

const PLACE: Record<string, string> = {
  sheet: 'Opened Start a session',
  pick_seen: 'Saw the pick on Recover',
  pick_tap: 'Started the pick',
  record_seen: 'Saw "Cool down" after a recording',
  record_tap: 'Started a cool-down',
  ring_tap: 'Stretch from the Move ring',
  open_areas: 'Just stretch with areas ticked',
};

function refName(ref: string): string {
  if (ref === STRETCH_OPEN) return 'Just stretch';
  return routineById(ref)?.name ?? ref;
}

// Admin → Overview → Fitness → Recover (0468): who stretches, which
// stretches, Just stretch and its cap, and where people start them.
export function StretchAdminCard({ onLoaded }: { onLoaded?: (d: StretchOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<StretchOverview | null | undefined>(undefined);
  const [cap, setCap] = useState('');
  const [saving, setSaving] = useState(false);
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  const load = useCallback(() => {
    getStretchOverview()
      .then((d) => {
        setData(d);
        if (d) {
          setCap(String(d.config.openMaxMin));
          onLoadedRef.current?.(d);
        }
      })
      .catch(() => setData(null));
  }, []);
  useFocusEffect(load);

  const saveCap = async () => {
    const n = Number(cap);
    setSaving(true);
    try {
      await setStretchConfig(n);
      load();
    } catch (e) {
      Alert.alert('Not saved', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const rows: [string, string][] = data
    ? [
        ['Stretched this week', `${data.people7d} people · ${data.sessions7d} sessions · ${data.minutes7d.toLocaleString()} min`],
        ['Last 30 days / ever', `${data.people30d} / ${data.tried} people`],
        ['Started and stopped without saving, this week', String(data.stopped7d)],
        [
          'Just stretch, last 30 days',
          `${data.open.sessions30d} sessions · ${data.open.people30d} people${data.open.avgMin != null ? ` · ${data.open.avgMin} min on average` : ''} · ${data.open.capped30d} reached the cap`,
        ],
      ]
    : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Recover</Text>
      <Text style={styles.footNote}>
        Stretching from Move → Start a session: the stretches by sport, the pick, Just stretch and the cool-down after a recording. Test accounts left out.
      </Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.loadError}>Run 0468_stretching.sql to see these numbers.</Text>
      ) : (
        <>
          {rows.map(([label, value]) => (
            <View key={label} style={styles.row}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.value}>{value}</Text>
            </View>
          ))}
          <View style={styles.row}>
            <Text style={styles.label}>Each stretch, last 30 days</Text>
            {data.byRef.length === 0 ? (
              <Text style={styles.value}>None yet</Text>
            ) : (
              data.byRef.map((r) => (
                <Text key={r.ref} style={styles.line}>
                  {refName(r.ref)}: {r.sessions30d} · {r.people30d} people
                  {r.avgMin != null ? ` · ${r.avgMin} min` : ''}
                </Text>
              ))
            )}
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Where they start, last 7 days</Text>
            {data.places.length === 0 ? (
              <Text style={styles.value}>Nothing yet</Text>
            ) : (
              data.places.map((p, i) => (
                <Text key={`${p.what}-${p.ref ?? ''}-${i}`} style={styles.line}>
                  {PLACE[p.what] ?? p.what}
                  {p.ref ? ` (${refName(p.ref)})` : ''}: {p.n7d} · {p.people7d} people
                </Text>
              ))
            )}
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Just stretch counts its first … minutes</Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput value={cap} onChangeText={setCap} keyboardType="number-pad" style={styles.input} accessibilityLabel="Minutes Just stretch counts" />
              <Pressable
                onPress={saveCap}
                disabled={saving || cap === String(data.config.openMaxMin)}
                style={[
                  styles.save,
                  (saving || cap === String(data.config.openMaxMin)) && {
                    opacity: 0.4,
                  },
                ]}
                accessibilityRole="button"
              >
                <Text style={styles.saveText}>{saving ? 'Saving…' : 'Save'}</Text>
              </Pressable>
            </View>
          </View>
        </>
      )}
    </Card>
  );
}

export function stretchAdminLine(d: StretchOverview): string {
  return `${d.people7d} stretched this week · ${d.tried} ever`;
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    row: {
      gap: 4,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: withAlpha(colors.text, 0.07),
    },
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
    save: {
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 8,
      backgroundColor: colors.accent,
    },
    saveText: { color: '#fff', fontFamily: font.headingSemibold },
  });
}
