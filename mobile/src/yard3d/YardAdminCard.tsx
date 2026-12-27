import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// Today as your hound's yard (0441) on Admin. Publish → Daily has the two
// switches (Steve, Dec 2026: "a switch for turning on the opt-in tour, and also
// a switch for just having it in customize today. I want to have non-admins try
// it out before a tour show it on next-open"); Overview → Status has the
// numbers. Before either switch, only admins and test accounts can pick it.

export type YardOverview = {
  customize: boolean;
  tour_on: boolean;
  on_yard: number;
  tried: number;
  back_to_classic: number;
  // The yard in 2D (0447): missing before it has run.
  on_2d?: number;
  tried_2d?: number;
  tour: { shown: number; yes: number; no: number };
  week: Record<string, { people: number; n: number }>;
};

export async function getYardOverview(): Promise<YardOverview> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_today_yard_overview');
  if (error) throw new Error(error.message);
  return data as YardOverview;
}

export function yardSummary(o: YardOverview): string {
  const sw = o.tour_on ? 'Tour on' : o.customize ? 'In Customize Today' : 'Admins only';
  return `${sw} · ${o.on_yard} on the yard${o.on_2d ? ` (${o.on_2d} in 2D)` : ''} · ${o.tried} tried it`;
}

const TAPS: [string, string][] = [
  ['tap_day', 'Your day'],
  ['tap_board', 'Move board'],
  ['tap_games', 'Your games'],
  ['tap_hound', 'Your hound'],
  ['tap_pair', 'Pair streak'],
  ['tap_train', 'Training'],
  ['tap_stick', 'The stick (Fetch Trail)'],
  ['tap_pile', 'The bone pile (Bone Pile)'],
  ['tap_toys', 'The toy box (Pup Up)'],
  ['tap_gift', 'The year\'s gift (2026 in Hound)'],
  ['tap_paper', 'The paper (The Daily Sniff)'],
  ['tap_global', 'The featured Global'],
  ['tap_legends', 'The signpost (Hound Legends)'],
  ['action_needs', 'Action: needs you'],
  ['action_games', 'Action: play your turns'],
  ['action_train', 'Action: training run'],
  ['action_pair', 'Action: pair streak'],
  ['action_hound', 'Action: the Kennel'],
  ['action_board', 'Action: Move board'],
];

export function YardAdminCard({ editable, onLoaded }: { editable?: boolean; onLoaded?: (o: YardOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<YardOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(async () => {
    try {
      const x = await getYardOverview();
      setO(x);
      setErr(null);
      loaded.current?.(x);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t load.');
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const save = async (p: Record<string, boolean>) => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('admin_set_today_yard', { p });
      if (error) throw new Error(error.message);
      await load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (err && !o) return <Text style={styles.err}>{err.includes('admin_today_yard') ? 'Run 0441 first.' : err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;

  const sw = (label: string, detail: string, value: boolean, key: string) => (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.sub}>{detail}</Text>
      </View>
      <Switch
        value={value}
        disabled={busy}
        onValueChange={(v) => save({ [key]: v })}
        trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
        ios_backgroundColor={withAlpha(colors.text, 0.3)}
      />
    </View>
  );
  const stat = (v: number, l: string) => (
    <View style={styles.stat}>
      <Text style={styles.statV}>{v.toLocaleString()}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );

  if (editable) {
    return (
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <Text style={styles.h}>Today as your hound’s yard</Text>
        <Text style={styles.sub}>3D builds (1.3.0 and later) only. Admins and test accounts can pick it in Customize Today with both off.</Text>
        {sw('In Customize Today', 'Everyone can pick the yard in Customize Today. No tour, nothing shown unasked.', o.customize, 'customize')}
        {sw('Opt-in tour on next open', 'Everyone who hasn’t answered sees the tour the next time they open Hound: Try the yard or Keep Classic.', o.tour_on, 'tour')}
        <Text style={styles.sub}>{yardSummary(o)}</Text>
      </View>
    );
  }

  const wk = (k: string) => o.week[k] ?? { people: 0, n: 0 };
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.sub}>
        {o.customize ? 'In Customize Today for everyone. ' : 'Not in Customize Today yet (admins and test accounts only). '}
        {o.tour_on ? 'The tour is on.' : 'The tour is off.'} Switches on Publish → Daily.
      </Text>
      <View style={styles.stats}>
        {stat(o.on_yard, 'on the yard now')}
        {stat(o.tried, 'ever tried it')}
        {stat(o.back_to_classic, 'went back to Classic')}
      </View>
      <Text style={styles.h}>2D or 3D</Text>
      <View style={styles.stats}>
        {stat(o.on_2d ?? 0, 'on the 2D yard now')}
        {stat(o.tried_2d ?? 0, 'ever tried 2D')}
        {stat(wk('look_three_d').people, 'back to 3D this week')}
      </View>
      <Text style={styles.h}>The tour</Text>
      <View style={styles.stats}>
        {stat(wk('tour_shown').people, 'shown this week')}
        {stat(o.tour.yes, 'Try the yard')}
        {stat(o.tour.no, 'Keep Classic')}
      </View>
      <Text style={styles.h}>This week in the yard</Text>
      <Text style={styles.sub}>
        Opened by {wk('open').people} people ({wk('open').n} times).
      </Text>
      {TAPS.map(([k, l]) => (
        <View key={k} style={styles.row}>
          <Text style={[styles.label, { flex: 1 }]}>{l}</Text>
          <Text style={styles.sub}>
            {wk(k).people} people · {wk(k).n} taps
          </Text>
        </View>
      ))}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 16, padding: 14, gap: 12 },
    err: { color: colors.amber, fontSize: 13 },
    h: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text, marginTop: 4 },
    label: { fontSize: 14, color: colors.text },
    sub: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.7) },
    stats: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    statL: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  });
}
