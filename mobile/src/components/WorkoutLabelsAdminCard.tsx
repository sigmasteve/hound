import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getWorkoutLabelsOverview, kindLabel, type WorkoutLabelsOverview } from '../move/workoutLabels';

// The one line on the fold: "12 of 40 Others named this week".
export function workoutLabelsSummary(d: WorkoutLabelsOverview): string {
  return d.others_7d > 0 ? `${d.named_7d} of ${d.others_7d} Others named this week` : `${d.tried} have named one`;
}

// Admin → Fitness → Move → Named workouts (0547): how many of the workouts that
// arrive as "Other" people say something about, and what they were. Counts and
// kinds only, never the names people type.
export function WorkoutLabelsAdminCard({ onLoaded }: { onLoaded?: (d: WorkoutLabelsOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<WorkoutLabelsOverview | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getWorkoutLabelsOverview()
        .then((d) => {
          setData(d);
          if (d) onLoaded?.(d);
        })
        .catch(() => setData(null));
    }, [onLoaded]),
  );

  const rows: [string, string][] = data
    ? [
        ['Named one, ever', `${data.tried} people · ${data.total} workouts`],
        ['Last 7 days', `${data.named_7d} of ${data.others_7d} Others named · ${data.people_7d} people (${data.others_people_7d} had an Other)`],
        [
          'What they were',
          Object.entries(data.kinds ?? {})
            .sort((a, b) => b[1] - a[1])
            .map(([k, n]) => `${kindLabel(k) ?? 'No kind'} ${n}`)
            .join(' · ') || '–',
        ],
        ['Typed a name', `${data.typed} of ${data.total}`],
        ['Used a name again', `${data.again} ${data.again === 1 ? 'name' : 'names'}`],
      ]
    : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Named workouts</Text>
      <Text style={styles.footNote}>Workouts that arrive from Health as Other, and what people say they were. The kind never changes the points.</Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.loadError}>Run 0547_workout_labels.sql to see these numbers.</Text>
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
