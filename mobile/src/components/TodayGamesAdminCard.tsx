import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getTodayGamesOverview, type TodayGamesOverview } from '../home/todayGames';

// Admin → Overview → Status → Your games on Today (0356): who hides games
// from Today, keeps their own order, holds a game for its menu and unpins;
// and each What's new tour: shown, finished, skipped, and covered by a new
// account's first tour.
export function TodayGamesAdminCard({ onChanged }: { onChanged?: (o: TodayGamesOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<TodayGamesOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getTodayGamesOverview()
        .then((d) => {
          setData(d);
          setError(null);
          onChanged?.(d);
        })
        .catch((e) => setError(e instanceof Error && /admin_today_games_overview/.test(e.message) ? 'Run 0356_today_games.sql to see these numbers.' : e instanceof Error ? e.message : 'Could not load it.'));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Your games and ring shortcuts</Text>
      <Text style={styles.note}>Who you play on each icon, hold a game or a Your day ring for its menu, and the sheet’s Unpin, hide and drag. Test accounts left out.</Text>
      {error ? (
        <Text style={styles.note}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View>
          <Line label="Hiding a game from Today" value={`${data.hidingPeople} people · ${data.hiddenGames} games`} styles={styles} />
          <Line label="Their own order" value={`${data.orderedPeople} people · ${data.order7d} drags this week`} styles={styles} />
          <Line label="Held a game for its menu, this week" value={`${data.holdPeople7d} people · ${data.hold7d} times`} styles={styles} />
          <Line label="Unpinned, this week" value={String(data.unpin7d)} styles={styles} />
          <Line
            label="Held a Your day ring, this week (0357)"
            value={`${data.ringHoldPeople7d} people · Move ${data.ringHolds7d.move} · Fasting ${data.ringHolds7d.fasting} · Steps ${data.ringHolds7d.steps}`}
            styles={styles}
          />
          {data.ringActions7d.length > 0 && (
            <Line label="Shortcuts picked" value={data.ringActions7d.map((a) => `${a.action.replace(/_/g, ' ')} ${a.n}`).join(' · ')} styles={styles} />
          )}
          {data.tours.length > 0 && (
            <View style={[styles.row, { gap: 4 }]}>
              <Text style={styles.label}>What’s new tours</Text>
              {data.tours.map((t) => (
                <Text key={t.tour} style={styles.small}>
                  {t.tour}: shown {t.shown} · finished {t.done} · skipped {t.skipped} · in a first tour {t.covered}
                </Text>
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
