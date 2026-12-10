import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { HowToPlayAdminLine } from './HowToPlay';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { GAME_NAME, GAMES, getRangeOverview, setRangeConfig, type RangeConfig, type RangeOverview } from '../range/rangeApi';

// Admin → Overview → Games → Hound Range (0365): games running (Globals and
// anyone's), who hit this week, the balls (free and from Move points), each
// game's average day, the clubs, the rings, the green, Power and Steady,
// golden balls, the sponsor's target hits, bays, Paw Coins, prize Bones, and
// the numbers (range_config) to change.

const FIELDS: { key: keyof RangeConfig; label: string }[] = [
  { key: 'free_balls', label: 'Free balls a day (1 to 30)' },
  { key: 'per_pts', label: 'Move points for more balls (100 to 50,000)' },
  { key: 'balls_per', label: '... that many more balls (1 to 10)' },
  { key: 'max_balls', label: 'Most balls a day (1 to 60, the free ones included)' },
  { key: 'power_need', label: 'Strength Move points for Power (0 = everyone)' },
  { key: 'power_yd', label: 'Power: yards added to each club’s top (0 to 40)' },
  { key: 'steady_need', label: 'Cardio Move points for Steady (0 = everyone)' },
  { key: 'golden_mult', label: 'The golden ball scores × (1 to 10)' },
  { key: 'sponsor_mult', label: 'The sponsor’s target scores × (1 to 10)' },
  { key: 'paw_rate', label: 'Points for 1 Paw Coin, in a Global (1 to 1,000)' },
  { key: 'sponsor_balls', label: 'Bonus balls for a visit to the sponsor, once a day (0 to 5, 0 = off)' },
];

export function rangeAdminLine(o: RangeOverview): string {
  return `${o.players7d} hit this week · ${o.balls7d.toLocaleString()} balls · ${o.rings7d.bull} bullseyes`;
}

export function RangeAdminCard({ onChanged }: { onChanged?: (o: RangeOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<RangeOverview | null | undefined>(undefined);
  const [form, setForm] = useState<Partial<Record<keyof RangeConfig, string>>>({});
  const [saving, setSaving] = useState(false);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  const load = useCallback(() => {
    getRangeOverview()
      .then((d) => {
        setData(d);
        if (d?.config) {
          setForm(Object.fromEntries(FIELDS.filter((f) => d.config[f.key] != null).map((f) => [f.key, String(d.config[f.key])])));
          changed.current?.(d);
        }
      })
      .catch(() => setData(null));
  }, []);
  useFocusEffect(load);

  const save = async () => {
    const c: Partial<RangeConfig> = {};
    for (const f of FIELDS) {
      const v = form[f.key];
      if (v != null && v !== '' && Number.isFinite(Number(v))) c[f.key] = Math.round(Number(v));
    }
    setSaving(true);
    try {
      await setRangeConfig(c);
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
  const pct = (n: number, of: number) => (of > 0 ? `${Math.round((n / of) * 100)}%` : '–');

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Hound Range</Text>
      <HowToPlayAdminLine game="range" />
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0364_range_kind.sql and then 0365_hound_range.sql to see these.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('games live / all', `${data.gamesLive} / ${data.gamesAll}`)}
            {stat('Globals', String(data.globalsAll))}
            {stat('ever hit', `${data.playedEver} of ${data.players}`)}
          </View>
          <Text style={styles.sub}>This week</Text>
          <View style={styles.grid}>
            {stat('hit', String(data.players7d))}
            {stat('balls', data.balls7d.toLocaleString())}
            {stat('from Move points', data.moveBalls7d.toLocaleString())}
          </View>
          <View style={styles.grid}>
            {stat('days played', String(data.days7d))}
            {stat('balls a day', data.avgBallsDay != null ? String(data.avgBallsDay) : '–')}
            {stat('in the green', pct(data.green7d, data.balls7d))}
          </View>
          {GAMES.filter((g) => data.byGame[g]).map((g) => (
            <Text key={g} style={styles.note}>
              {GAME_NAME[g]}: {data.byGame[g]!.days} days, {data.byGame[g]!.avg} a day on average
            </Text>
          ))}
          <Text style={styles.note}>
            Clubs: Wedge {data.clubs7d.wedge} · Iron {data.clubs7d.iron} · Driver {data.clubs7d.driver}
          </Text>
          <Text style={styles.note}>
            Rings: bull {data.rings7d.bull} · middle {data.rings7d.mid} · outer {data.rings7d.outer} · missed {data.rings7d.miss}
          </Text>
          <View style={styles.grid}>
            {stat('Power / Steady', `${data.power7d} / ${data.steady7d}`)}
            {stat('golden balls', String(data.golden7d))}
            {stat('sponsor hits', String(data.sponsorHits7d))}
          </View>
          <Text style={styles.note}>
            Best day {data.bestDay7d ? `${data.bestDay7d.score.toLocaleString()} (${data.bestDay7d.name})` : '–'} · {data.coins7d.toLocaleString()} Paw Coins paid · {data.bays} bays, {data.inBays} people in one ·{' '}
            {data.prizeBonesAll.toLocaleString()} prize Bones paid, ever
          </Text>

          <Text style={styles.sub}>The numbers</Text>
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
