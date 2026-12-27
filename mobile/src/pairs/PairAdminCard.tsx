import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { adminSetPairConfig, getPairMatchesOverview, getPairsOverview, type PairMatchesOverview, type PairsOverview } from './pairsApi';

// Admin → Overview → Fitness → Pair streaks (0439): pairs running, people in
// them, asked / said yes / said no / ended in 30 days, the goals they picked,
// how long the streaks are, the last 30 days' days (both did it, frozen,
// broken), Bones paid, the pushes sent and opened, and the switches and numbers.
// Fair match (0452): who saw a match, the taps, asks from a match against the
// rest and how long their streaks last.

export function PairAdminCard({ onLoaded }: { onLoaded?: (o: PairsOverview) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<PairsOverview | null>(null);
  const [fm, setFm] = useState<PairMatchesOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The parent hands a new callback each render: keep the latest without reloading.
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(async () => {
    try {
      const x = await getPairsOverview();
      setO(x);
      setErr(null);
      loaded.current?.(x);
      setFm(await getPairMatchesOverview());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t load.');
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const save = async (p: Record<string, unknown>) => {
    setBusy(true);
    try {
      await adminSetPairConfig(p);
      await load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (err && !o) return <Text style={styles.err}>{err.includes('admin_pairs_overview') ? 'Run 0439 first.' : err}</Text>;
  if (!o) return <ActivityIndicator color={colors.accent} />;

  const stat = (v: number, l: string) => (
    <View style={styles.stat}>
      <Text style={styles.statV}>{v.toLocaleString()}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );
  const sw = (label: string, value: boolean, key: string) => (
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
  const step = (label: string, value: number, onChange: (v: number) => void, min: number, max: number, by = 1) => (
    <View style={styles.row}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      <Pressable disabled={busy || value - by < min} onPress={() => onChange(value - by)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`Less ${label}`}>
        <Text style={styles.stepTxt}>−</Text>
      </Pressable>
      <Text style={styles.stepVal}>{value.toLocaleString()}</Text>
      <Pressable disabled={busy || value + by > max} onPress={() => onChange(value + by)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`More ${label}`}>
        <Text style={styles.stepTxt}>+</Text>
      </Pressable>
    </View>
  );
  const d = o.days_30;
  const push = (k: string, l: string) => `${l}: ${o.pushes_30[k]?.sent ?? 0} sent, ${o.pushes_30[k]?.opened ?? 0} opened`;
  const bones = o.config.bones ?? {};

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.stats}>
        {stat(o.active, 'pairs running')}
        {stat(o.people, 'people in one')}
        {stat(o.waiting, 'waiting for a yes')}
      </View>
      <Text style={styles.sub}>
        Last 30 days: {o.asked_30} asked, {o.accepted_30} said yes, {o.declined_30} said no, {o.ended_30} ended. Goals running: own Move goal {o.by_goal.own ?? 0}, one number{' '}
        {o.by_goal.number ?? 0}, fasting {o.by_goal.fast ?? 0}.
      </Text>
      <Text style={styles.sub}>
        Streaks now: {o.streaks.zero} at 0, {o.streaks.to6} at 1-6, {o.streaks.to29} at 7-29, {o.streaks.plus30} at 30+. Longest running {o.streaks.longest}, best ever{' '}
        {o.streaks.best_ever}.
      </Text>
      <Text style={styles.sub}>
        Days in 30: {d.settled} settled, {d.both} both did it ({d.settled ? Math.round((d.both / d.settled) * 100) : 0}%), {d.frozen} held by a freeze, {d.broken} broke it.{' '}
        {o.bones_paid.toLocaleString()} Bones paid at milestones.
      </Text>
      <Text style={styles.sub}>
        {push('pair_turn', '"Your turn" pushes')}. {push('pair_risk', '"Ends tonight" pushes')}.
      </Text>
      {fm && (
        <>
          <Text style={styles.h}>Fair match</Text>
          <Text style={styles.sub}>
            Last 30 days: {fm.shownPeople30} saw a match, {fm.pick30} tapped Pair with on it, {fm.next30} Next match, {fm.picker30} picked a match from the list.
          </Text>
          <Text style={styles.sub}>
            Asks from a match: {fm.askedMatched30}, {fm.acceptedMatched30} said yes ({fm.askedMatched30 ? Math.round((fm.acceptedMatched30 / fm.askedMatched30) * 100) : 0}%). Other asks:{' '}
            {fm.askedOther30}, {fm.acceptedOther30} said yes ({fm.askedOther30 ? Math.round((fm.acceptedOther30 / fm.askedOther30) * 100) : 0}%). {fm.activeMatched} matched pairs running; best
            streak on average {fm.avgBestMatched} matched, {fm.avgBestOther} the rest.
          </Text>
        </>
      )}
      <Text style={styles.h}>Settings</Text>
      {sw('Pair streaks are on', o.config.enabled, 'enabled')}
      {sw('"Sam’s done. Your turn" push', o.config.push_turn, 'push_turn')}
      {sw('"Your streak ends tonight" push (from 7 PM, streaks of 3+)', o.config.push_risk, 'push_risk')}
      {step('Freezes a week, each', o.config.freezes_week, (v) => save({ freezes_week: v }), 0, 7)}
      {step('Pairs at once', o.config.max_pairs, (v) => save({ max_pairs: v }), 1, 20)}
      {Object.keys(bones)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => (
          <React.Fragment key={k}>{step(`Bones each at ${k} days`, Number(bones[k]), (v) => save({ bones: { ...bones, [k]: v } }), 0, 5000, 25)}</React.Fragment>
        ))}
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
