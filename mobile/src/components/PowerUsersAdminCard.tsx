import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { filterLine, getPowerOverview, type PowerOverview } from '../admin/powerUsers';

// Admin → Overview → Games → Power users (0288): how many power users
// admins have added to Global challenges, and how many stayed in.
export function PowerUsersAdminCard({ onChanged }: { onChanged?: (o: PowerOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<PowerOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getPowerOverview()
        .then((d) => {
          setData(d);
          setError(null);
          onChanged?.(d);
        })
        .catch((e) =>
          setError(
            e instanceof Error && /admin_global_power_overview/.test(e.message)
              ? 'Run 0288_global_power_users.sql to see these numbers.'
              : e instanceof Error
                ? e.message
                : 'Could not load the numbers.',
          ),
        );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const rows: [string, string][] = data
    ? [
        ['Added', `${data.added} (${data.people} people, ${data.challenges} ${data.challenges === 1 ? 'challenge' : 'challenges'})`],
        ['Added in the last 30 days', `${data.added30d}`],
        ['Still in', `${data.stillIn}${data.added ? ` (${Math.round((data.stillIn / data.added) * 100)}%)` : ''}`],
        ['Left', `${data.left}`],
        ['The filter last used', filterLine(data.config)],
      ]
    : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Power users</Text>
      <Text style={styles.footNote}>People who’ve been in a lot of Global challenges, added to a new one from Publish → a Global challenge → Add power users.</Text>
      {error ? (
        <Text style={styles.footNote}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          {rows.map(([label, value]) => (
            <View key={label} style={styles.row}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.value}>{value}</Text>
            </View>
          ))}
          {data.byChallenge.length > 0 && <Text style={[styles.label, { marginTop: 4 }]}>By challenge, newest first</Text>}
          {data.byChallenge.map((c) => (
            <View key={c.name + c.at} style={styles.row}>
              <Text style={styles.label}>{c.name}</Text>
              <Text style={styles.value}>
                {c.added} added · {c.stillIn} still in
              </Text>
            </View>
          ))}
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    row: { gap: 2, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
  });
}
