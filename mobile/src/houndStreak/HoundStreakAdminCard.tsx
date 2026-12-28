import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { PactsAdminSection } from '../pacts/PactsAdminSection';
import { getStreakAdmin, setStreakAdmin, type StreakAdmin } from './houndStreakApi';

// One Hound streak (0458) on Admin → Overview → Status: who has one and how
// long, how days are kept, freezes earned and used, the launch's count-back,
// the 7 PM push, the Bones paid, and the numbers to change.

export function houndStreakSummary(o: StreakAdmin): string {
  if (!o.config.enabled) return 'Off';
  return `${o.streaks.on.toLocaleString()} on a streak · ${o.streaks.d7.toLocaleString()} at 7+ · ${o.kept_today.toLocaleString()} kept today`;
}

type NumKey = 'move_floor' | 'freeze_days' | 'freeze_move' | 'freeze_max' | 'risk_hour' | 'push_hour';
const NUMS: [NumKey, string, string][] = [
  ['move_floor', 'Move points that keep a day', 'Steps + Move points today'],
  ['freeze_days', 'A freeze every N days kept', '0 turns this way off'],
  ['freeze_move', 'A freeze every N Move points', '0 turns this way off'],
  ['freeze_max', 'Most freezes held', ''],
  ['risk_hour', 'At risk from (hour)', 'The chip turns orange and the action under the yard shows'],
  ['push_hour', 'Push from (hour)', 'Their own time, until 9 PM'],
];
const HOW: [string, string][] = [
  ['move', 'Move points'],
  ['game', 'A game'],
  ['fast', 'A fast'],
  ['calm', 'A breath session'],
  ['freeze', 'A freeze'],
];

export function HoundStreakAdminCard({ onLoaded }: { onLoaded?: (o: StreakAdmin) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<StreakAdmin | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Partial<Record<NumKey, string>>>({});
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const take = (x: StreakAdmin) => {
    setO(x);
    setErr(null);
    loaded.current?.(x);
  };
  const load = useCallback(async () => {
    try {
      take(await getStreakAdmin());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t load.');
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const save = async (p: Partial<StreakAdmin['config']>) => {
    setBusy(true);
    try {
      take(await setStreakAdmin(p));
      setEdit({});
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (err && !o) return <Text style={styles.err}>{err.includes('admin_hound_streak') ? 'Run 0458 first.' : err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;
  const c = o.config;

  const sw = (label: string, detail: string, value: boolean, key: 'enabled' | 'push_enabled') => (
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
  const ev = (k: string) => o.events_7[k] ?? 0;
  const changed = Object.entries(edit).filter(([k, v]) => v !== undefined && v !== '' && Number(v) !== c[k as NumKey]);
  const saveNums = () => {
    const p: Partial<StreakAdmin['config']> = {};
    for (const [k, v] of changed) {
      const n = Math.round(Number(v));
      if (!Number.isFinite(n) || n < 0) return Alert.alert('Check the numbers', 'Whole numbers, 0 or more.');
      p[k as NumKey] = n;
    }
    save(p);
  };
  const stops = Object.entries(c.stops)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([d, b]) => `${d} days ${b}`)
    .join(' · ');

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.sub}>
        A day counts with any one: {c.move_floor.toLocaleString()} Move points, a fast finished, or a play in any game. Freezes are
        earned (every {c.freeze_days} days kept{c.freeze_move > 0 ? ` and every ${c.freeze_move.toLocaleString()} Move points` : ''}, up to{' '}
        {c.freeze_max}), never bought.
      </Text>
      {sw('The Hound streak is on', 'Off hides the chip, the sheet and the action, and stops the push.', c.enabled, 'enabled')}
      {sw('The 7 PM push', 'For streaks of 3+, when today isn’t kept yet. Not on a day a pair streak’s push went.', c.push_enabled, 'push_enabled')}
      <View style={styles.stats}>
        {stat(o.streaks.on, 'on a streak')}
        {stat(o.streaks.d7, 'at 7 days+')}
        {stat(o.streaks.d30, 'at 30 days+')}
      </View>
      <View style={styles.stats}>
        {stat(o.kept_today, 'kept today')}
        {stat(o.streaks.longest, 'longest now')}
        {stat(o.streaks.best_ever, 'best ever')}
      </View>
      <Text style={styles.h}>How days were kept, last 7 days</Text>
      {HOW.map(([k, l]) => (
        <View key={k} style={styles.row}>
          <Text style={[styles.label, { flex: 1 }]}>{l}</Text>
          <Text style={styles.sub}>{(o.how_7[k] ?? 0).toLocaleString()} days</Text>
        </View>
      ))}
      <Text style={styles.h}>Freezes, last 7 days</Text>
      <View style={styles.stats}>
        {stat(ev('freeze_earned'), 'earned')}
        {stat(ev('freeze_used'), 'used')}
        {stat(ev('broke'), 'streaks broken')}
      </View>
      <Text style={styles.sub}>
        {o.freezes_held.toLocaleString()} freezes held now · {ev('tap_freeze_info').toLocaleString()} opened “What’s a freeze?” ·{' '}
        {ev('tap_sheet').toLocaleString()} opened the streak
      </Text>
      <Text style={styles.h}>The launch</Text>
      <Text style={styles.sub}>
        {o.launch.started.toLocaleString()} started with days carried over (average {o.launch.average}), {o.launch.seen.toLocaleString()} saw
        the welcome.
      </Text>
      <Text style={styles.h}>The push, last 7 days</Text>
      <View style={styles.stats}>
        {stat(o.pushes_7.sent, 'sent')}
        {stat(o.pushes_7.opened, 'opened')}
        {stat(o.pushes_7.kept, 'kept the day after it')}
      </View>
      <Text style={styles.sub}>{o.push_off.toLocaleString()} turned it off in Settings.</Text>
      <Text style={styles.h}>Bones</Text>
      <Text style={styles.sub}>
        {o.bones_7.toLocaleString()} this week, {o.bones_all.toLocaleString()} in all. Stops: {stops}, then every {c.stop_every} days{' '}
        {c.stop_every_bones}.
      </Text>
      <PactsAdminSection />
      <Text style={styles.h}>The numbers</Text>
      {NUMS.map(([k, l, d]) => (
        <View key={k} style={styles.row}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.label}>{l}</Text>
            {d ? <Text style={styles.sub}>{d}</Text> : null}
          </View>
          <TextInput
            value={edit[k] ?? String(c[k])}
            onChangeText={(t) => setEdit((e) => ({ ...e, [k]: t.replace(/[^0-9]/g, '') }))}
            keyboardType="number-pad"
            style={styles.input}
            editable={!busy}
          />
        </View>
      ))}
      {changed.length > 0 && (
        <Pressable onPress={saveNums} disabled={busy} style={[styles.btn, { borderColor: colors.accent }]}>
          <Text style={[styles.btnT, { color: colors.accent }]}>Save</Text>
        </Pressable>
      )}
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
    input: {
      minWidth: 80,
      textAlign: 'right',
      fontSize: 15,
      color: colors.text,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      backgroundColor: withAlpha(colors.text, 0.06),
    },
    btn: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginTop: 4 },
    btnT: { fontSize: 13.5, fontFamily: font.headingSemibold },
  });
}
