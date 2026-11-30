import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getFootballOverview, type FootballOverview } from '../challenges/footballApi';

// Admin → Overview → Games → Punt, Pass & Kick (0298): games running, who
// played this week, tries by event, Breakaway runs and touchdowns, the
// average day's score and the week's longest run.
export function FootballAdminCard({ onChanged }: { onChanged?: (o: FootballOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<FootballOverview | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getFootballOverview()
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
      <Text style={text.h4}>Punt, Pass &amp; Kick</Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0297_football_kind.sql and then 0298_football.sql to see these.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('games running', String(data.gamesLive))}
            {stat('ever played', String(data.players))}
            {stat('played this week', String(data.players7d))}
          </View>
          <View style={styles.grid}>
            {stat('punts this week', String(data.tries7d.punt))}
            {stat('passes', String(data.tries7d.pass))}
            {stat('kicks', String(data.tries7d.kick))}
          </View>
          <View style={styles.grid}>
            {stat('punts with backspin', String(data.puntSpin7d.back))}
            {stat('no spin', String(data.puntSpin7d.none))}
            {stat('topspin', String(data.puntSpin7d.top))}
          </View>
          <View style={styles.grid}>
            {stat('Breakaway runs', String(data.runs7d))}
            {stat('touchdowns', String(data.tds7d))}
            {stat('longest run', data.bestRun7d != null ? `${data.bestRun7d} yds` : '–')}
          </View>
          <Text style={styles.note}>
            Average day&rsquo;s score this week: {data.avgDayScore7d != null ? Math.round(data.avgDayScore7d) : '–'} points. Pick a Global&rsquo;s events (punt, pass,
            kick, Breakaway) when you publish it.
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
