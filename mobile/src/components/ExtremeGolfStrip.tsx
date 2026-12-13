import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { WEATHER_ICON, WEATHER_NAME } from '../challenges/golf';
import type { GolfGame } from '../challenges/golfApi';

// Extreme Golf on the challenge page (0401; the Extreme Golf row of
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): the EXTREME tag, and today's
// weather on each hole of the course with its wind, over the game's card.
export const EXTREME_COLOR = '#ff6a3d';

export function ExtremeGolfStrip({ game, isGlobal }: { game: GolfGame; isGlobal: boolean }) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors, mode), [colors, mode]);
  const x = game.extreme;
  if (!x) return null;
  return (
    <View style={styles.card} accessibilityLabel={`Extreme Golf. Today: ${x.days.map((d) => `hole ${d.no} ${WEATHER_NAME[d.weather]} ${d.mph} mph`).join(', ')}`}>
      <View style={styles.head}>
        <Text style={styles.tag}>⚡ EXTREME</Text>
        <Text style={styles.note} numberOfLines={1}>
          {isGlobal ? `Places pay ${x.mult}× the Bones` : 'Wind, weather and more to clear'}
        </Text>
      </View>
      <Text style={styles.label}>Today, hole by hole</Text>
      <View style={styles.row}>
        {x.days.map((d) => (
          <View key={d.no} style={styles.cell}>
            <Text style={styles.icon}>{WEATHER_ICON[d.weather]}</Text>
            <Text style={styles.mph}>{d.mph}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function makeStyles(colors: Palette, mode: string) {
  return StyleSheet.create({
    card: {
      borderRadius: 16,
      padding: 12,
      gap: 8,
      backgroundColor: withAlpha(EXTREME_COLOR, mode === 'light' ? 0.08 : 0.12),
      borderWidth: 1,
      borderColor: withAlpha(EXTREME_COLOR, 0.4),
    },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    tag: {
      backgroundColor: EXTREME_COLOR,
      color: '#1b1d29',
      borderRadius: 8,
      overflow: 'hidden',
      paddingHorizontal: 8,
      paddingVertical: 3,
      fontSize: 11,
      fontFamily: font.headingSemibold,
      letterSpacing: 0.6,
    },
    note: { flex: 1, fontSize: 12.5, color: withAlpha(colors.text, 0.7) },
    label: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    row: { flexDirection: 'row', gap: 4 },
    cell: { flex: 1, alignItems: 'center', paddingVertical: 5, borderRadius: 8, backgroundColor: withAlpha(colors.text, 0.06) },
    icon: { fontSize: 14 },
    mph: { fontSize: 10.5, color: withAlpha(colors.text, 0.75) },
  });
}
