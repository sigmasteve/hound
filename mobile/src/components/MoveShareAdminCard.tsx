import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getMoveShareOverview, type MoveShareOverview } from '../move/moveShare';

// The one line on the fold: "6 shared today's Move this week".
export function moveShareSummary(d: MoveShareOverview): string {
  return d.people_7d > 0 ? `${d.people_7d} shared their Move day this week` : `${d.tried} have shared it`;
}

const list = (o: Record<string, number> | null | undefined, names: Record<string, string>) =>
  Object.entries(o ?? {})
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${names[k] ?? k} ${n}`)
    .join(' · ') || '–';

// Admin → Fitness → Move → Today's Move card (0546): who shares their day from
// Move, which picture, and whether they add resting heart rate and breathless
// minutes when they can.
export function MoveShareAdminCard({ onLoaded }: { onLoaded?: (d: MoveShareOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<MoveShareOverview | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getMoveShareOverview()
        .then((d) => {
          setData(d);
          if (d) onLoaded?.(d);
        })
        .catch(() => setData(null));
    }, [onLoaded]),
  );

  const rows: [string, string][] = data
    ? [
        ['Shared it, ever', `${data.tried}`],
        ['Last 7 days', `${data.people_7d} people · ${data.shares_7d} shares · ${data.opens_7d} opened the sheet`],
        ['Picture', list(data.pictures, { work: "Today's work", stats: 'Stats', yard3d: 'Yard 3D', yard2d: 'Yard', hound: 'Hound', hound3d: 'Hound 3D' })],
        ['Resting heart rate', `on ${data.resting_on_7d} of the ${data.resting_offered_7d} shares that could add it`],
        ['Breathless minutes', `on ${data.breathless_on_7d} of the ${data.breathless_offered_7d} shares that could add it`],
        ['Workouts on the card', list(data.workouts, { '0': 'None', '1': 'One', '2': 'Two', '3+': 'Three or more' })],
      ]
    : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Today's Move card</Text>
      <Text style={styles.footNote}>Sharing the day from Move's Today card: Move points, the workouts, and resting heart rate or breathless minutes if they switch them on.</Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.loadError}>Run 0546_move_share.sql to see these numbers.</Text>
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
