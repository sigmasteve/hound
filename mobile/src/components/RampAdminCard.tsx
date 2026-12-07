import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { HowToPlayAdminLine } from './HowToPlay';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getRampOverview, type RampOverview } from '../challenges/rampApi';

// Admin → Overview → Games → Ramp Roll (0314): games running, who rolled
// this week, where the balls landed, flicks against the meters, the hot and
// big balls, the Paw Coins paid and the week's high game.
export function RampAdminCard({ onChanged }: { onChanged?: (o: RampOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<RampOverview | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getRampOverview()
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
      <Text style={text.h4}>Ramp Roll</Text>
      <HowToPlayAdminLine game="ramproll" />
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0312_lanes_ramproll_kinds.sql, 0313 and then 0314_ramp_roll.sql to see these.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('games running', String(data.gamesLive))}
            {stat('ever joined', String(data.players))}
            {stat('rolled this week', String(data.players7d))}
          </View>
          <View style={styles.grid}>
            {stat('balls', String(data.balls7d))}
            {stat('full games (9 balls)', String(data.fullGames7d))}
            {stat('average game', data.avgGame7d != null ? String(Math.round(data.avgGame7d)) : '–')}
          </View>
          <View style={styles.grid}>
            {stat('100 pockets', String(data.rings7d['100']))}
            {stat('50s', String(data.rings7d['50']))}
            {stat('off the rings', String(data.rings7d['0']))}
          </View>
          <View style={styles.grid}>
            {stat('by flick', String(data.flicks7d))}
            {stat('by the meters', String(data.meters7d))}
            {stat('hot / big balls', `${data.hot7d} / ${data.big7d}`)}
          </View>
          <Text style={styles.note}>
            This week: {data.coins7d.toLocaleString()} Paw Coins paid into Prize Counter wallets. High game{' '}
            {data.highGame7d != null ? `${data.highGame7d}${data.highGame7dName ? ` (${data.highGame7dName})` : ''}` : '–'}.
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
