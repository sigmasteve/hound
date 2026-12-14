import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getWorldAdmin, type WorldAdmin } from '../world/worldApi';

// Admin → Overview → Games → Walk Around the World (0402): each world tour,
// how far round, the stops and laps, its fastest lap, the pushes for big
// countries and their opens, the moments seen, stamped and shared; how
// people look at it (globe or map, spins, the passport) and the
// Globetrotters.

export function worldSummary(o: WorldAdmin): string {
  const live = o.challenges.filter((c) => c.live);
  if (!o.challenges.length) return 'No world tour yet';
  const c = live[0] ?? o.challenges[0];
  return `${c.name}: ${c.last ? `at ${c.last}` : 'setting off'}${c.laps ? ` · ${c.laps} lap${c.laps === 1 ? '' : 's'}` : ''} · ${o.globetrotters} Globetrotters`;
}

export function WorldAdminCard({ onChanged }: { onChanged?: (o: WorldAdmin) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<WorldAdmin | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      getWorldAdmin()
        .then((x) => {
          setO(x);
          onChanged?.(x);
        })
        .catch((e) => setErr(e instanceof Error ? e.message : 'Could not load.'));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  if (err) return <Text style={styles.small}>{err}</Text>;
  if (!o) return <ActivityIndicator />;
  const v = (k: string) => o.views[k] ?? { people: 0, times: 0 };
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.row}>
        <Stat label="Globe" value={`${v('globe').people}`} sub={`${v('spin').people} spun it`} styles={styles} />
        <Stat label="Map" value={`${v('map').people}`} sub="people" styles={styles} />
        <Stat label="Passport" value={`${v('passport').people}`} sub="opened it" styles={styles} />
        <Stat label="Globetrotters" value={`${o.globetrotters}`} sub="went round" styles={styles} />
      </View>
      {o.challenges.length === 0 && <Text style={styles.small}>A Distance pool of 24,901 miles walks round the world (the Global template, Walk Around the World).</Text>}
      {o.challenges.map((c) => (
        <View key={c.id} style={styles.item}>
          <Text style={styles.name}>
            {c.name}
            {c.live ? '' : ' · ended'}
          </Text>
          <Text style={styles.small}>
            {Math.round(c.total).toLocaleString('en-US')} of {Math.round(c.goal).toLocaleString('en-US')} mi · {c.reached} stops reached
            {c.last ? `, last ${c.last}` : ''}
            {c.laps ? ` · ${c.laps} lap${c.laps === 1 ? '' : 's'}, fastest ${c.fastestDays} days` : ''}
          </Text>
          <Text style={styles.small}>
            Pushes {c.pushes} (opened {c.opened}) · moments seen {c.seen}, stamped {c.stamped}, shared {c.shared}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Stat({ label, value, sub, styles }: { label: string; value: string; sub: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.small}>{sub}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    stat: { flexGrow: 1, minWidth: '45%', padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    statLabel: { fontSize: 11, letterSpacing: 0.6, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6) },
    statValue: { fontSize: 20, fontFamily: font.headingSemibold, color: colors.text },
    item: { gap: 2, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.15) },
    name: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    small: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.7) },
  });
}
