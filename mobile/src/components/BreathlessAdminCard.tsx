import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getBreathlessOverview, type BreathlessOverview } from '../breathless/breathlessApi';

function pct(part: number, whole: number): string {
  return whole > 0 ? ` (${Math.round((part / whole) * 100)}%)` : '';
}

// Admin → Overview → Fitness → Breathless minutes (0315): who turned it
// on, whose watch sends heart rate, and who reaches the goal. Reloads each
// time Admin comes into view.
export function BreathlessAdminCard({ onLoaded }: { onLoaded?: (d: BreathlessOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<BreathlessOverview | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getBreathlessOverview()
        .then((d) => {
          setData(d);
          if (d) onLoaded?.(d);
        })
        .catch(() => setData(null));
    }, [onLoaded]),
  );

  const rows: [string, string][] = data
    ? [
        ['Counting now', `${data.on}${data.off > 0 ? ` · ${data.off} turned it off` : ''} · ${data.everOn} ever`],
        ['Max from their age', `${data.byAge}${pct(data.byAge, data.on)}`],
        ['Heart rate reached Hound, last 7 days', `${data.withData7d}${pct(data.withData7d, data.on)}`],
        ['Had any breathless minutes, last 7 days', `${data.anyMinutes7d}`],
        ['Hit their goal at least once, last 7 days', `${data.peopleAtGoal7d}`],
        ['Days at the goal, last 7 days', `${data.daysAtGoal7d} of ${data.days7d}${pct(data.daysAtGoal7d, data.days7d)}`],
        ['Minutes on a day with heart rate', data.avgMinutes7d == null ? '–' : `${Math.round(data.avgMinutes7d * 10) / 10} on average`],
        ['Typical zone', data.medianZone7d == null ? '–' : `${data.medianZone7d} bpm and up`],
      ]
    : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Breathless minutes</Text>
      <Text style={styles.footNote}>
        Minutes at 75% of max heart rate or more, counted on the phone from a watch&rsquo;s heart rate. Android
        reads heart rate from 1.3.0.
      </Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.loadError}>Run 0315_breathless.sql to see these numbers.</Text>
      ) : (
        rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
          </View>
        ))
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    row: { gap: 2, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
  });
}
