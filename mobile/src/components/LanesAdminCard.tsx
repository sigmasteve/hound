import React, { useCallback, useMemo, useState } from 'react';
import { HowToPlayAdminLine } from './HowToPlay';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getLanesOverview, type LanesOverview } from '../challenges/lanesApi';

// Admin → Overview → Games → Kennel Lanes (0313): games running, who
// bowled this week, balls, strikes and gutters, full games, swipes against
// the meters, the perks and the week's high game.
export function LanesAdminCard({ onChanged }: { onChanged?: (o: LanesOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<LanesOverview | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getLanesOverview()
        .then((d) => {
          setData(d);
          if (d) onChanged?.(d);
        })
        .catch(() => setData(null));
    }, [onChanged]),
  );

  const stat = (label: string, value: string) => (
    <View style={styles.stat}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Kennel Lanes</Text>
      <HowToPlayAdminLine game="lanes" />
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0312_lanes_ramproll_kinds.sql and then 0313_kennel_lanes.sql to see these.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('games running', String(data.gamesLive))}
            {stat('ever joined', String(data.players))}
            {stat('bowled this week', String(data.players7d))}
          </View>
          <View style={styles.grid}>
            {stat('days bowled', String(data.days7d))}
            {stat('full games (10 frames)', String(data.fullGames7d))}
            {stat('balls', String(data.balls7d))}
          </View>
          <View style={styles.grid}>
            {stat('strikes', String(data.strikes7d))}
            {stat('gutter balls', String(data.gutters7d))}
            {stat('high game', data.highGame7d != null ? `${data.highGame7d}${data.highGame7dName ? ` · ${data.highGame7dName}` : ''}` : '–')}
          </View>
          <View style={styles.grid}>
            {stat('by swipe', String(data.swipes7d))}
            {stat('by the meters', String(data.meters7d))}
            {stat('heavy / steady balls', `${data.heavy7d} / ${data.steady7d}`)}
          </View>
          <Text style={styles.note}>This week. Pick a Global&rsquo;s prizes and how its week is scored (every day or the best few) when you publish it.</Text>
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
