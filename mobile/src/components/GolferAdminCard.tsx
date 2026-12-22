import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getGolferOverview, type GolferOverview } from '../three/golferPref';

// Admin → Overview → Games → Who swings in 3D golf (0366): how many picked
// a man or a woman over their hound (everyone starts with the hound), the
// skin tones picked, which game they picked it in, and changes this week.

const GAME: Record<string, string> = { golf: 'Golf', puttputt: 'Putt-Putt', range: 'Hound Range', derby: 'the Derby', baseball: 'Baseball', horse: 'H-O-R-S-E', threept: '3-Point Contest', dunk: 'Hound Dunk', breakaway: 'Breakaway' };

export function GolferAdminCard({ onChanged }: { onChanged?: (o: GolferOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<GolferOverview | null | undefined>(undefined);
  const changed = useRef(onChanged);
  changed.current = onChanged;
  const load = useCallback(() => {
    getGolferOverview()
      .then((d) => {
        setData(d);
        if (d) changed.current?.(d);
      })
      .catch(() => setData(null));
  }, []);
  useFocusEffect(load);
  const stat = (label: string, value: string) => (
    <View style={styles.stat}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Who swings in 3D golf</Text>
      <Text style={styles.note}>Golf, Putt-Putt, Hound Range, the Home Run Derby, Baseball, H-O-R-S-E and the 3-Point Contest in 3D: your hound (where everyone starts), a man or a woman. Only the picture: every shot plays the same.</Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0366_golfer_choice.sql to see these.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('a man', String(data.man))}
            {stat('a woman', String(data.woman))}
            {stat('back to the hound', String(data.hound))}
          </View>
          <Text style={styles.note}>
            Skin tones (lightest to darkest): {[1, 2, 3, 4, 5].map((t) => data.tones[String(t)] ?? 0).join(' · ')}
          </Text>
          <Text style={styles.note}>
            Picked in: {Object.entries(data.byGame).map(([g, n]) => `${GAME[g] ?? g} ${n}`).join(' · ') || '–'}
          </Text>
          <Text style={styles.note}>
            This week: {data.changes7d} changes by {data.people7d} people
          </Text>
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    grid: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    value: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    label: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
  });
}
