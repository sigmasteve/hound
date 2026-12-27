import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { finishClock, RACE_NAME, type RaceDistance } from '../train/plan';
import { getRaceAdmin, setRaceConfig, type RaceAdmin } from '../train/trainApi';

// Admin → Overview → Fitness → Training for a race (0404): who has a plan,
// for what, from Health or typed in, how their days were done (Hound's
// Record, a watch, typed in), the weeks kept and the finishers, the club race
// groups, and the switch and the Bones.

export function raceSummary(o: RaceAdmin): string {
  if (!o.plans) return 'No plans yet';
  return `${o.live} training now · ${o.finished} finished · ${o.workouts_done.toLocaleString('en-US')} runs ticked`;
}

const DIST_LABEL = (d: string) => RACE_NAME[d as RaceDistance] ?? d;

export function RaceAdminCard({ onLoaded }: { onLoaded?: (o: RaceAdmin) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [o, setO] = useState<RaceAdmin | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [week, setWeek] = useState('');
  const [finish, setFinish] = useState('');
  const [saving, setSaving] = useState(false);

  const show = (x: RaceAdmin) => {
    setO(x);
    setWeek(String(x.config.week_bones));
    setFinish(String(x.config.finish_bones));
    onLoaded?.(x);
  };
  useFocusEffect(
    useCallback(() => {
      getRaceAdmin()
        .then(show)
        .catch((e) => setErr(e instanceof Error ? e.message : 'Could not load.'));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  const save = async (enabled: boolean | null) => {
    setSaving(true);
    try {
      show(await setRaceConfig(enabled, enabled === null ? parseInt(week, 10) || 0 : null, enabled === null ? parseInt(finish, 10) || 0 : null));
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (err) return <Text style={styles.small}>{err}</Text>;
  if (!o) return <ActivityIndicator />;
  const n = (k: string) => o.notes[k] ?? { people: 0, times: 0 };
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.row}>
        <Stat label="Training now" value={`${o.live}`} sub={`${o.paused} paused`} styles={styles} />
        <Stat label="Finished" value={`${o.finished}`} sub={`${o.ended} ended early`} styles={styles} />
        <Stat label="Tried it" value={`${o.people}`} sub={`${o.plans} plans`} styles={styles} />
        <Stat label="Start from Health" value={`${o.from_health}`} sub={`${o.plans - o.from_health} typed in`} styles={styles} />
      </View>
      <Text style={styles.small}>
        By race: {Object.entries(o.by_distance).map(([k, v]) => `${DIST_LABEL(k)} ${v}`).join(', ') || 'none'} · how:{' '}
        {Object.entries(o.by_style).map(([k, v]) => `${k === 'runwalk' ? 'run / walk' : k === 'walk' ? 'walk it' : 'run'} ${v}`).join(', ') || 'none'}
      </Text>
      <Text style={styles.small}>
        Days done {o.workouts_done.toLocaleString('en-US')} (Hound {o.done_by.hound ?? 0}, watch {o.done_by.watch ?? 0}, typed in {o.done_by.hand ?? 0}, strength{' '}
        {o.done_by.strength ?? 0}) · missed {o.workouts_missed} · moved {o.moved} · weeks kept {o.weeks_paid} · {o.bones.toLocaleString('en-US')} Bones paid
      </Text>
      <Text style={styles.small}>
        Coached in Record: {n('start_hound').people} people, {n('start_hound').times} runs ({n('coach_step').times} steps barked) · “I’ll use my watch” {n('watch').people} · Health read{' '}
        {n('health_read').people}, typed in {n('manual_base').people} · days opened {n('detail').times} ({n('detail').people} people) · moved {n('move').times}
        {' '}· runs linked {n('link').times} ({n('link').people} people) · days with 2+ runs: linked {n('link_more').times}, added up by themselves {n('sum').times} · runs taken off {n('unlink').times}
      </Text>
      <Text style={styles.small}>
        Club race groups: {o.groups} · plans in a group: {o.in_groups}
      </Text>
      {o.recent.length > 0 && (
        <View>
          <Text style={styles.statLabel}>LATEST PLANS</Text>
          {o.recent.map((r, i) => (
            <View key={i} style={styles.item}>
              <Text style={styles.name}>
                {r.name} · {r.race_name || DIST_LABEL(r.distance)}
              </Text>
              <Text style={styles.small}>
                {r.weeks} weeks{r.race_date ? `, race ${r.race_date}` : ''} · {r.done}/{r.total} done · {r.status}
                {r.finish_s ? ` · finished ${finishClock(r.finish_s)}` : ''}
              </Text>
            </View>
          ))}
        </View>
      )}
      <View style={styles.switchRow}>
        <Text style={[styles.name, { flex: 1 }]}>Training plans are open</Text>
        <Switch
          trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
          value={o.config.enabled}
          disabled={saving}
          onValueChange={(v) => save(v)}
          accessibilityLabel="Training plans are open"
        />
      </View>
      <View style={styles.row}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.small}>Bones a week kept</Text>
          <TextInput value={week} onChangeText={setWeek} keyboardType="number-pad" style={styles.input} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.small}>Bones for the race</Text>
          <TextInput value={finish} onChangeText={setFinish} keyboardType="number-pad" style={styles.input} />
        </View>
      </View>
      <Pressable onPress={() => save(null)} disabled={saving} style={[styles.btn, saving && { opacity: 0.5 }]} accessibilityRole="button">
        <Text style={styles.btnText}>{saving ? 'Saving…' : 'Save the Bones'}</Text>
      </Pressable>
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
    switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
    input: { minHeight: 40, borderRadius: 10, paddingHorizontal: 10, fontSize: 15, color: colors.text, backgroundColor: withAlpha(colors.text, 0.06) },
    btn: { minHeight: 44, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    btnText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
  });
}
