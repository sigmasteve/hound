import React, { useCallback, useMemo, useRef, useState } from 'react';
import { HowToPlayAdminLine } from './HowToPlay';
import { ActivityIndicator, Alert, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getBkOverview, setBkConfig, type BkConfig, type BkOverview } from '../challenges/breakawayApi';

// Admin → Overview → Games → Breakaway (0334): games running, who ran this
// week, the runs and how they ended (tackled, out of juice, touchdown), the
// average yards and juice, the water bottles, the tacklers beaten by each
// move, the runs Move points opened, the touchdowns on few Move points
// (Steve: someone with less Move points should still have a shot), the
// prize Bones, the games on 7 lanes and their pitches (0465), and the
// numbers (breakaway_config) to change.

type Key = keyof BkConfig;
const FIELDS: { key: Key; label: string }[] = [
  { key: 'juiceBase', label: 'Juice to start, in yards (5 to 70)' },
  { key: 'juicePer', label: 'Move points for 1 more yard of juice (25 to 10,000)' },
  { key: 'bottleYards', label: 'A water bottle adds, in yards (0 to 30)' },
  { key: 'beatYards', label: 'A tackler beaten adds, in yards (0 to 20)' },
  { key: 'runsFree', label: 'Free runs a day (1 to 10)' },
  { key: 'runsPer', label: 'Move points for another run (100 to 50,000)' },
  { key: 'runsMax', label: 'Most runs a day (1 to 10, at least the free ones)' },
  { key: 'pitchYards', label: 'A pitch costs, in yards of juice (0 to 20; new games)' },
  { key: 'pitchFree', label: 'Free pitches a run (0 to 5)' },
  { key: 'pitchPer', label: 'Move points for another pitch (100 to 50,000)' },
  { key: 'pitchMax', label: 'Most pitches a run (0 to 5)' },
];

const HOW_LABEL: Record<string, string> = { block: 'Blockers', spin: 'Spins', hurdle: 'Hurdles', stiff: 'Stiff-arms' };

export function BreakawayAdminCard({ onChanged }: { onChanged?: (o: BkOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<BkOverview | null | undefined>(undefined);
  const [form, setForm] = useState<Partial<Record<Key, string>>>({});
  const [saving, setSaving] = useState(false);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  const load = useCallback(() => {
    getBkOverview()
      .then((d) => {
        setData(d);
        if (d) {
          setForm(Object.fromEntries(FIELDS.map((f) => [f.key, String(d.config[f.key])])));
          changed.current?.(d);
        }
      })
      .catch(() => setData(null));
  }, []);
  useFocusEffect(load);

  const save = async () => {
    const c: Partial<BkConfig> = {};
    for (const f of FIELDS) {
      const v = form[f.key];
      if (v != null && v !== '' && Number.isFinite(Number(v))) c[f.key] = Math.round(Number(v));
    }
    setSaving(true);
    try {
      await setBkConfig(c);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const stat = (label: string, value: string) => (
    <View style={styles.stat}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Breakaway</Text>
      <HowToPlayAdminLine game="breakaway" />
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0333_breakaway_kind.sql and then 0334_breakaway.sql to see these.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('games live / all', `${data.gamesLive} / ${data.gamesAll}`)}
            {stat('ever joined', String(data.players))}
            {stat('ever ran', String(data.playedEver))}
          </View>
          <Text style={styles.sub}>This week</Text>
          <View style={styles.grid}>
            {stat('ran', String(data.players7d))}
            {stat('runs', data.runs7d.toLocaleString())}
            {stat('touchdowns', String(data.tds7d))}
          </View>
          <View style={styles.grid}>
            {stat('tackled', String(data.tackled7d))}
            {stat('out of juice', String(data.tired7d))}
            {stat('water bottles', data.bottles7d.toLocaleString())}
          </View>
          <View style={styles.grid}>
            {stat('average yards', data.avgYards7d != null ? String(data.avgYards7d) : '–')}
            {stat('average juice (yards)', data.avgJuice7d != null ? String(data.avgJuice7d) : '–')}
          </View>
          <Text style={styles.sub}>Tacklers beaten, by move</Text>
          <View style={styles.grid}>
            {(['block', 'spin', 'hurdle', 'stiff'] as const).map((h) => (
              <React.Fragment key={h}>{stat(HOW_LABEL[h], String(data.beaten7d[h] ?? 0))}</React.Fragment>
            ))}
          </View>
          <View style={styles.grid}>
            {stat('runs opened by Move points', String(data.moveRuns7d))}
            {stat('touchdowns on under 2,000 Move points', String(data.lowPointTds7d))}
          </View>
          <View style={styles.grid}>{stat('prize Bones paid, ever', data.prizeBonesAll.toLocaleString())}</View>
          <Text style={styles.sub}>7 lanes and the pitch (games made since 0465)</Text>
          <View style={styles.grid}>
            {stat('games on 7 lanes', String(data.gamesV2))}
            {stat('their runs this week', data.runsV27d.toLocaleString())}
          </View>
          <View style={styles.grid}>
            {stat('pitches', String(data.pitched7d))}
            {stat('runs with a pitch', String(data.pitchRuns7d))}
            {stat('of them touchdowns', String(data.pitchTds7d))}
          </View>

          <Text style={styles.sub}>The numbers</Text>
          <Text style={styles.note}>Each run keeps the numbers it was played with; a change applies to the next runs.</Text>
          {FIELDS.map((f) => (
            <View key={f.key} style={styles.field}>
              <Text style={styles.label}>{f.label}</Text>
              <TextInput
                value={form[f.key] ?? ''}
                onChangeText={(v) => setForm((x) => ({ ...x, [f.key]: v.replace(/[^0-9]/g, '') }))}
                keyboardType="number-pad"
                style={styles.input}
                accessibilityLabel={f.label}
              />
            </View>
          ))}
          <Button label="Save the numbers" small disabled={saving} onPress={() => void save()} />
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    grid: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    value: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    label: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
    sub: { fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.75) },
    field: { gap: 4 },
    input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), paddingHorizontal: 10, color: colors.text, fontSize: 15 },
  });
}
