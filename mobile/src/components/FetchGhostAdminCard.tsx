import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getGhostOverview, setFetchConfig, type GhostOverview } from '../fetchTrail/fetchApi';

// Admin → Overview → Hound → Fetch Trail ghosts (0372; Steve, Dec 2026:
// "Build out ghost mode in Fetch trail with a friend"): who has raced a
// ghost, against friends or their own best, the wins, the races back after
// "Sam beat your ghost", the pushes and their opens, whose ghosts are raced
// most, and the push's switch.
export function FetchGhostAdminCard({ onLoaded }: { onLoaded?: (d: GhostOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<GhostOverview | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(() => {
    getGhostOverview().then((d) => {
      setData(d);
      if (d) loaded.current?.(d);
    });
  }, []);
  useFocusEffect(load);

  const setPush = async (v: boolean) => {
    setSaving(true);
    try {
      await setFetchConfig({ ghost_push: v });
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (data === undefined) return <ActivityIndicator color={colors.accent} />;
  if (data === null)
    return (
      <Card elevated={false}>
        <Text style={styles.warn}>Run 0372_fetch_ghost.sql to see these numbers.</Text>
      </Card>
    );
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '–');
  const rows: [string, string][] = [
    ['Raced a ghost, ever', `${data.tried} ${data.tried === 1 ? 'person' : 'people'} · ${data.races.toLocaleString()} races`],
    ['This week', `${data.racers7d} ${data.racers7d === 1 ? 'person' : 'people'} · ${data.races7d} races`],
    ['Against', `a friend ${data.friendRaces7d} · their own best ${data.ownRaces7d}`],
    ['Won', `${data.wins7d} of ${data.races7d} (${pct(data.wins7d, data.races7d)}) · ${data.friendWins7d} against a friend`],
    ['Raced back', `${data.raceBacks7d} races against someone who'd beaten their ghost`],
    ['"Beat your ghost" pushes', `${data.pushes7d} sent · ${data.pushOpens7d} opened (${pct(data.pushOpens7d, data.pushes7d)})`],
    ['Runs a ghost can race', `${data.tracedRuns7d} of ${data.runs7d} this week (phones on this update send their trail)`],
    ['Most raced', data.top.length ? data.top.map((x) => `${x.name} ${x.races}`).join(' · ') : '–'],
  ];
  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Fetch Trail ghosts</Text>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.value}>Tell them when their ghost is beaten</Text>
          <Text style={styles.label}>"Sam beat your ghost on Fetch Trail": once a day at most, in their waking hours, and only with their Move board & Fetch Trail switch on.</Text>
        </View>
        <Switch
          trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
          value={data.pushOn}
          disabled={saving}
          onValueChange={setPush}
          accessibilityLabel="Tell them when their ghost is beaten"
        />
      </View>
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    warn: { fontSize: 14, color: colors.amber },
    row: { gap: 2 },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  });
}
