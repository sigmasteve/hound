import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getRaceCheckAdmin, setRaceCheck, type RaceCheckAdmin } from '../train/planCheck';

// Admin → Overview → Fitness → AI plan check (0410): the two switches, the
// model (Haiku to start; Steve: "option to change models later"), what it
// costs and whether people take its advice. Last 30 days, test accounts left
// out.

const MODEL_NAME: Record<string, string> = {
  'claude-haiku-5-5': 'Haiku · fast, cheapest',
  'claude-sonnet-5-5': 'Sonnet · ~20× Haiku',
  'claude-opus-5-5': 'Opus · ~40× Haiku',
};
const CODE_NAME: Record<string, string> = {
  too_few_weeks: 'Too few weeks for the distance',
  big_first_week: 'Big first week',
  long_run_jump: 'Long run grows too fast',
  too_many_runs: 'Too many runs a week for now',
  pace_gap: 'Goal pace far from easy pace',
  long_run_short: 'Peak long run short for the race',
  race_too_long: 'Race too long for where they are',
  other: 'Other',
};

export function raceCheckSummary(o: RaceCheckAdmin): string {
  if (!o.config.start_on && !o.config.weekly_on) return 'Off';
  if (!o.checked && !o.checkins) return 'On · no plans checked yet';
  return `${o.checked} plans checked · ${o.flagged} flagged · ${o.checkins} check-ins`;
}

export function RaceCheckAdminCard({ onLoaded }: { onLoaded?: (o: RaceCheckAdmin) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<RaceCheckAdmin | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const show = (x: RaceCheckAdmin) => {
    setO(x);
    onLoaded?.(x);
  };
  useFocusEffect(
    useCallback(() => {
      getRaceCheckAdmin()
        .then(show)
        .catch((e) => setErr(e instanceof Error ? e.message : 'Could not load.'));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  const save = async (p: Parameters<typeof setRaceCheck>[0]) => {
    setSaving(true);
    try {
      show(await setRaceCheck(p));
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (err) return <Text style={styles.small}>{err}</Text>;
  if (!o) return <ActivityIndicator />;
  const sw = (label: string, sub: string, value: boolean, on: (v: boolean) => void) => (
    <View style={styles.switchRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{label}</Text>
        <Text style={styles.small}>{sub}</Text>
      </View>
      <Switch
        trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
        ios_backgroundColor={withAlpha(colors.text, 0.3)}
        value={value}
        disabled={saving}
        onValueChange={on}
        accessibilityLabel={label}
      />
    </View>
  );
  return (
    <View style={{ gap: 12 }}>
      {sw('Check new plans', 'When someone taps Start my plan', o.config.start_on, (v) => save({ start: v }))}
      {sw('Monday check-in', 'Only after a light or a strong week', o.config.weekly_on, (v) => save({ weekly: v }))}
      <View style={{ gap: 6 }}>
        <Text style={styles.statLabel}>MODEL</Text>
        <View style={styles.chips}>
          {o.models.map((m) => {
            const on = m === o.config.model;
            return (
              <Pressable
                key={m}
                onPress={() => !on && save({ model: m })}
                disabled={saving}
                style={[styles.chip, on && { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.14) }]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
              >
                <Text style={[styles.chipText, on && { color: colors.accentActive, fontFamily: font.headingSemibold }]}>{MODEL_NAME[m] ?? m}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.small}>The dog photos’ key · {o.config.per_day} start checks a person a day</Text>
      </View>
      <View style={styles.row}>
        <Stat label="Plans checked" value={`${o.checked}`} sub={`${o.people} people`} styles={styles} />
        <Stat label="Flagged" value={`${o.flagged}`} sub={`${o.red} with a red`} styles={styles} />
        <Stat label="Fixes applied" value={`${o.fixes}`} sub={`${o.started} started`} styles={styles} />
        <Stat label="Started with a red" value={`${o.started_red}`} sub="kept their plan anyway" styles={styles} />
        <Stat label="Check-ins" value={`${o.checkins}`} sub={`${o.light} light · ${o.strong} strong`} styles={styles} />
        <Stat label="Eased" value={`${o.eased}`} sub={`${o.kept} kept the plan`} styles={styles} />
        <Stat label="Cost" value={`$${Number(o.cost_usd).toFixed(2)}`} sub={o.avg_ms ? `${(o.avg_ms / 1000).toFixed(1)} s a check` : 'last 30 days'} styles={styles} />
        <Stat label="Failed or slow" value={`${o.failed}`} sub="no card shown" styles={styles} />
      </View>
      {o.by_code.length > 0 && (
        <View>
          <Text style={styles.statLabel}>WHAT IT FLAGS</Text>
          {o.by_code.map((c) => (
            <View key={c.code} style={styles.item}>
              <Text style={[styles.small, { flex: 1, color: colors.text }]}>
                {c.level === 'red' ? '⛔ ' : '⚠ '}
                {CODE_NAME[c.code] ?? c.code}
              </Text>
              <Text style={styles.small}>
                {c.n} · {c.fixed} fixed
              </Text>
            </View>
          ))}
        </View>
      )}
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
    item: { flexDirection: 'row', gap: 8, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.15) },
    name: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    small: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.7) },
    switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 10 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, justifyContent: 'center', borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.15) },
    chipText: { fontSize: 13, color: colors.text },
  });
}
