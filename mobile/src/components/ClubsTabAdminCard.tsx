import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getClubsTabOverview, type ClubsTabEvent, type ClubsTabOverview } from '../clubs/clubsApi';

// Admin → Overview → Fitness → Clubs tab (0407): who pins clubs and which,
// how many are in more than 4 clubs (the ones the new tab is for), new public
// clubs this week, and how the tab is used (the last 30 days). Test accounts
// left out.

const EVENTS: [ClubsTabEvent, string][] = [
  ['see_all', 'Opened Your clubs'],
  ['search', 'Searched their clubs'],
  ['filter', 'Used a type chip'],
  ['pin', 'Pinned'],
  ['unpin', 'Unpinned'],
  ['open_pinned', 'Opened a pinned club'],
  ['open_new', 'Opened one from Something new'],
  ['open_all', 'Opened one from the list'],
  ['open_new_club', 'Opened a new public club'],
];

export function ClubsTabAdminCard({ onChanged }: { onChanged?: (o: ClubsTabOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<ClubsTabOverview | null | undefined>(undefined);
  useFocusEffect(
    useCallback(() => {
      getClubsTabOverview().then((d) => {
        setData(d);
        if (d) onChanged?.(d);
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  const stat = (label: string, value: number) => (
    <View style={styles.stat}>
      <Text style={styles.value}>{value.toLocaleString()}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Clubs tab</Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0407_clubs_tab.sql to see these.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('people pinning', data.pinners)}
            {stat('clubs pinned', data.pins)}
            {stat('in more than 4 clubs', data.many)}
            {stat('new public clubs this week', data.newPublic7d)}
          </View>
          {data.top.length > 0 && (
            <>
              <Text style={styles.sub}>Pinned most</Text>
              <Text style={styles.note}>{data.top.map((t) => `${t.name} ${t.pins}`).join(' · ')}</Text>
            </>
          )}
          <Text style={styles.sub}>The last 30 days (people · times)</Text>
          {EVENTS.map(([k, label]) => (
            <View key={k} style={styles.row}>
              <Text style={[styles.note, { flex: 1 }]}>{label}</Text>
              <Text style={styles.num}>
                {data.events[k]?.people ?? 0} · {data.events[k]?.times ?? 0}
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
    grid: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    value: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    label: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    num: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center' },
    sub: { fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.75) },
  });
}
