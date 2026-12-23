import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getChaseOverview, setChaseConfig, type ChaseOverview } from './raceChaseApi';

// Admin → Overview → Games → Move races: the chase (0471): who picked a chase
// and who left it to Hound, catches and holds, the Bones, the pushes, the 3D
// trail's views and its Leader / Whole field pans, and the switches.

export function chaseSummary(o: ChaseOverview): string {
  if (!o.config.enabled) return 'The chase is off';
  return `${o.pickers_7d} picked a chase this week · ${o.caught_7d} caught, ${o.held_7d} held off`;
}

export function RaceChaseAdminCard({ onLoaded }: { onLoaded?: (o: ChaseOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<ChaseOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(async () => {
    try {
      const x = await getChaseOverview();
      setO(x);
      setErr(null);
      loaded.current?.(x);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t load.');
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const save = async (p: Partial<ChaseOverview['config']>) => {
    setBusy(true);
    try {
      await setChaseConfig(p);
      await load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (err && !o) return <Text style={styles.err}>{err.includes('admin_race_chase_overview') ? 'Run 0471 first.' : err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;
  const c = o.config;
  const stat = (v: number, l: string) => (
    <View style={styles.stat}>
      <Text style={styles.statV}>{v.toLocaleString()}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );
  const sw = (label: string, value: boolean, key: keyof ChaseOverview['config']) => (
    <View style={styles.row}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      <Switch
        value={value}
        disabled={busy}
        onValueChange={(v) => save({ [key]: v })}
        trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
        ios_backgroundColor={withAlpha(colors.text, 0.3)}
      />
    </View>
  );
  const step = (label: string, value: number, key: 'caught_bones' | 'held_bones' | 'day_cap') => (
    <View style={styles.row}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      <Pressable disabled={busy || value < 5} onPress={() => save({ [key]: value - 5 })} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`Less ${label}`}>
        <Text style={styles.stepTxt}>−</Text>
      </Pressable>
      <Text style={styles.stepVal}>{value}</Text>
      <Pressable disabled={busy || value >= 500} onPress={() => save({ [key]: value + 5 })} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`More ${label}`}>
        <Text style={styles.stepTxt}>+</Text>
      </Pressable>
    </View>
  );
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '–');
  const seen = (k: string) => o.seen_7d?.[k] ?? 0;

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.stats}>
        {stat(o.live_races, 'races with the chase on')}
        {stat(o.pickers_7d, 'picked a chase (7 days)')}
        {stat(o.caught_7d, 'caught (7 days)')}
      </View>
      <Text style={styles.sub}>
        Last 7 days: {o.picks_7d} picks by {o.pickers_7d} people, {o.auto_7d} days left to Hound (whoever was just ahead). Settled: {o.caught_7d} caught,{' '}
        {o.held_7d} held off, {o.none_7d} with no Move points on either side. Picked chases caught {pct(o.caught_picked_7d, o.settled_picked_7d)}, Hound's{' '}
        {pct(o.caught_auto_7d, o.settled_auto_7d)}. {o.bones_7d.toLocaleString()} Bones, {o.tagged_pushes_7d} "is chasing you" pushes.
      </Text>
      <Text style={styles.sub}>
        Ever: {o.picks_ever} picks by {o.pickers_ever} people. The race, last 7 days: {seen('race3d')} saw it in 3D, {seen('race2d')} in 2D; {seen('leader')} tapped
        Leader, {seen('field')} Whole field; {seen('sheet')} opened the pick; {seen('push_open')} opened a chase push.
      </Text>
      {o.most_tagged?.length ? <Text style={styles.sub}>Most chased this week: {o.most_tagged.map((m) => `${m.name} (${m.n})`).join(', ')}.</Text> : null}
      <Text style={styles.h}>Settings</Text>
      {sw('The chase is on (races with rivals)', c.enabled, 'enabled')}
      {sw('Push when someone tags you', c.push_tagged, 'push_tagged')}
      {sw('Push the result the next day', c.push_result, 'push_result')}
      {step('Bones for a catch', c.caught_bones, 'caught_bones')}
      {step('Bones for holding off', c.held_bones, 'held_bones')}
      {step('Most chase Bones a person a day, all races', c.day_cap, 'day_cap')}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    err: { color: colors.amber, fontSize: 13 },
    h: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text, marginTop: 4 },
    label: { fontSize: 14, color: colors.text },
    sub: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.7) },
    stats: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.05) },
    statV: { fontSize: 18, fontFamily: font.headingSemibold, color: colors.text },
    statL: { fontSize: 11.5, color: withAlpha(colors.text, 0.6) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    stepBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: colors.divider, alignItems: 'center', justifyContent: 'center' },
    stepTxt: { fontSize: 18, color: colors.text },
    stepVal: { minWidth: 48, textAlign: 'center', fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
  });
}
