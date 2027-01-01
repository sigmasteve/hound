import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getYearRecapOverview, resetMyYearRecap, setYearRecapConfig, type YearRecapConfig, type YearRecapOverview } from './yearRecapApi';

// 2026 in Hound (0453) on Admin → Overview → Status: who saw the pop-up, who
// opened the recap and from where, how far they got, shares and saves, the
// Dec 27 push, and the switches.

export function yearRecapSummary(o: YearRecapOverview): string {
  if (!o.config.enabled) return 'Off';
  return `${o.opened.toLocaleString()} opened · ${o.popup.toLocaleString()} saw the pop-up · ${o.shared.toLocaleString()} shared`;
}

const FROM: [string, string][] = [
  ['popup', 'The pop-up'],
  ['box', 'The gift in the yard'],
  ['card', 'The card in Classic'],
  ['push', 'The Dec 27 push'],
];
const PAGES = ['You moved', 'You played', 'You and your hound', 'Your card'];

export function YearRecapAdminCard({ onLoaded }: { onLoaded?: (o: YearRecapOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<YearRecapOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(async () => {
    try {
      const x = await getYearRecapOverview();
      setO(x);
      setErr(null);
      loaded.current?.(x);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t load.');
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const save = async (p: Partial<YearRecapConfig>) => {
    setBusy(true);
    try {
      await setYearRecapConfig(p);
      await load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const again = async () => {
    setBusy(true);
    try {
      await resetMyYearRecap();
      Alert.alert('Done', 'Your pop-up and gift are back. Open Today again to see them.');
      await load();
    } catch (e) {
      Alert.alert('Couldn’t reset', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (err && !o) return <Text style={styles.err}>{err.includes('admin_year_recap') ? 'Run 0453 first.' : err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;
  const c = o.config;

  const sw = (label: string, detail: string, value: boolean, key: keyof YearRecapConfig) => (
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
  // How many got to each page or past it.
  const reached = (i: number) => Object.entries(o.pages).reduce((n, [k, v]) => (Number(k) >= i + 1 ? n + v : n), 0);

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.sub}>
        The pop-up shows on the first open from {c.pop_from} to {c.pop_to}; the gift in the yard and the card in Classic stay until{' '}
        {c.show_until}. Accounts under {c.min_days} days old get no pop-up.
      </Text>
      {sw('2026 in Hound is on', 'Off hides the pop-up, the gift and the card for everyone.', c.enabled, 'enabled')}
      {sw('Admins and test accounts see it now', 'So you can try it before Dec 26.', c.preview, 'preview')}
      {sw(`The push on ${c.push_on}`, 'One push, to people who haven’t opened Hound since the pop-up started.', c.push_enabled, 'push_enabled')}
      <View style={styles.stats}>
        {stat(o.popup, 'saw the pop-up')}
        {stat(o.opened, 'opened the recap')}
        {stat(o.later, 'tapped Later')}
      </View>
      <View style={styles.stats}>
        {stat(o.shared, 'shared their card')}
        {stat(o.saved, 'saved it')}
        {stat(o.hidden, 'hid the card')}
      </View>
      <View style={styles.stats}>
        {stat(o.pictures.stats ?? 0, 'shared with Stats')}
        {stat(o.pictures.yard3d ?? 0, 'with Yard 3D')}
        {stat(o.pictures.yard2d ?? 0, 'with the Yard')}
        {stat((o.pictures.hound ?? 0) + (o.pictures.hound3d ?? 0), `with the hound (${o.pictures.hound3d ?? 0} in 3D)`)}
      </View>
      <View style={styles.stats}>
        {stat(o.pushed, 'got the push')}
        {stat(o.pushOpened, 'opened it from the push')}
        {stat(o.people, 'have a recap')}
      </View>
      <Text style={styles.h}>Where they first opened it</Text>
      {FROM.map(([k, l]) => (
        <View key={k} style={styles.row}>
          <Text style={[styles.label, { flex: 1 }]}>{l}</Text>
          <Text style={styles.sub}>{(o.firstFrom[k] ?? 0).toLocaleString()} people</Text>
        </View>
      ))}
      <Text style={styles.h}>How far they got</Text>
      {PAGES.map((l, i) => (
        <View key={l} style={styles.row}>
          <Text style={[styles.label, { flex: 1 }]}>
            {i + 1}. {l}
          </Text>
          <Text style={styles.sub}>{reached(i).toLocaleString()} people</Text>
        </View>
      ))}
      {o.together ? (
        <Text style={styles.sub}>
          Everyone on Hound together: {(o.together.steps ?? 0).toLocaleString()} steps by {(o.together.people ?? 0).toLocaleString()} people,{' '}
          {(o.together.fast_hours ?? 0).toLocaleString()} hours fasted.
        </Text>
      ) : null}
      <Pressable onPress={again} disabled={busy} style={[styles.btn, { borderColor: colors.accent }]}>
        <Text style={[styles.btnT, { color: colors.accent }]}>Show it to me again</Text>
      </Pressable>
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
    btn: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginTop: 4 },
    btnT: { fontSize: 13.5, fontFamily: font.headingSemibold },
  });
}
