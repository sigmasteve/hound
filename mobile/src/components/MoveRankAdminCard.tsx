import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getMoveRankOverview, type MoveRankOverview } from '../rank/moveRankApi';

// Admin → Overview → Status → Move rank (0355): who opens the Move rank
// screen (Today's Move rank tile), how often, and the Last 7 days tab.
export function MoveRankAdminCard({ onChanged }: { onChanged?: (o: MoveRankOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<MoveRankOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getMoveRankOverview()
        .then((d) => {
          setData(d);
          setError(null);
          onChanged?.(d);
        })
        .catch((e) => setError(e instanceof Error && /admin_move_rank_overview/.test(e.message) ? 'Run 0355_move_rank_board.sql to see these numbers.' : e instanceof Error ? e.message : 'Could not load it.'));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Move rank</Text>
      <Text style={styles.note}>The screen behind Today’s Move rank tile: everyone on Hound, the countries and your friends, by steps + Move points.</Text>
      {error ? (
        <Text style={styles.note}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View>
          <Line label="People who opened it, ever" value={data.peopleEver.toLocaleString()} styles={styles} />
          <Line label="This week" value={`${data.people7d.toLocaleString()} people · ${data.opens7d.toLocaleString()} opens · ${data.weekTab7d.toLocaleString()} on Last 7 days`} styles={styles} />
          <Line label="Countries moving today" value={data.countriesToday.toLocaleString()} styles={styles} />
          {data.days.length > 0 && (
            <View style={[styles.row, { gap: 4 }]}>
              <Text style={styles.label}>By day</Text>
              {data.days.map((d) => (
                <View key={d.day} style={{ flexDirection: 'row' }}>
                  <Text style={[styles.small, { flex: 1 }]}>{d.day}</Text>
                  <Text style={styles.small}>
                    {d.people} {d.people === 1 ? 'person' : 'people'} · {d.opens} opens
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </Card>
  );
}

function Line({ label, value, styles }: { label: string; value: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.7) },
    row: { paddingVertical: 8, gap: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.text },
    small: { fontSize: 12.5, color: colors.text },
  });
}
