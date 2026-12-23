import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getStepFreshOverview, setStepFreshConfig, type StepFreshOverview } from '../admin/adminApi';

const EVENT: [string, string][] = [
  ['pill_new', '“steps just arrived” shown'],
  ['pill_zero', '“Health hasn’t sent today’s steps” shown'],
  ['pill_check', 'Check / Open Health'],
  ['pill_sync', 'Sync again'],
  ['pill_log', 'Log a workout (iPad)'],
  ['board_tag', 'Saw a “synced 4h ago” tag'],
  ['nudge_open', '6 PM nudge opened'],
];

// Inside Health syncs (0475): how fresh everyone's steps are, the Today pill
// and board tags, and the 6 PM "your steps stopped" nudge with its numbers.
// Nothing on a server without 0475.
export function StepFreshAdminSection() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [d, setD] = useState<StepFreshOverview | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getStepFreshOverview(7)
      .then(setD)
      .catch(() => {});
  }, []);
  useFocusEffect(load);

  if (!d) return null;
  const save = (c: Parameters<typeof setStepFreshConfig>[0]) => {
    setBusy(true);
    setStepFreshConfig(c)
      .then(load)
      .catch(() => {})
      .finally(() => setBusy(false));
  };
  const step = (key: 'staleHours' | 'boardHours', by: number, min: number, max: number) => {
    const v = Math.min(max, Math.max(min, d.config[key] + by));
    if (v !== d.config[key]) save({ [key]: v });
  };
  const stepper = (label: string, key: 'staleHours' | 'boardHours', min: number, max: number) => (
    <View style={styles.row}>
      <Text style={[styles.note, { flex: 1 }]}>{label}</Text>
      <Pressable disabled={busy} onPress={() => step(key, -1, min, max)} style={styles.btn} accessibilityLabel={`${label}: less`}>
        <Text style={styles.btnText}>−</Text>
      </Pressable>
      <Text style={styles.value}>{d.config[key]}h</Text>
      <Pressable disabled={busy} onPress={() => step(key, 1, min, max)} style={styles.btn} accessibilityLabel={`${label}: more`}>
        <Text style={styles.btnText}>+</Text>
      </Pressable>
    </View>
  );

  return (
    <>
      <Text style={styles.head}>When steps last arrived</Text>
      <Text style={styles.note}>
        People whose phone last sent steps above 0 (last 3 days): {d.fresh.hour} in the last hour · {d.fresh.hours} within{' '}
        {d.config.staleHours}h · {d.fresh.stale} older, today · {d.fresh.day} over a day ago
      </Text>
      <Text style={styles.note}>
        {EVENT.map(([k, l]) => `${l} ${d.events[k]?.times ?? 0} (${d.events[k]?.people ?? 0})`).join(' · ')}
      </Text>
      <Text style={styles.note}>
        6 PM nudge, 7 days: {d.nudges.sent} sent to {d.nudges.people} · {d.nudges.synced2h} synced within 2 hours
      </Text>
      <View style={styles.row}>
        <Text style={[styles.note, { flex: 1 }]}>6 PM “your steps stopped” nudge</Text>
        <Switch
          value={d.config.nudgeEnabled}
          disabled={busy}
          onValueChange={(v) => save({ nudgeEnabled: v })}
          trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
        />
      </View>
      {stepper('Nudge when the last steps are this old', 'staleHours', 2, 12)}
      {stepper('Tag a board number this old', 'boardHours', 1, 12)}
    </>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 12.5, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    head: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text, marginTop: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    btn: { width: 32, height: 32, borderRadius: 8, borderWidth: 1, borderColor: withAlpha(colors.text, 0.2), alignItems: 'center', justifyContent: 'center' },
    btnText: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    value: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text, minWidth: 30, textAlign: 'center' },
  });
}
