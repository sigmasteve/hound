import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { HowToPlayAdminLine } from './HowToPlay';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getThreePtOverview, setThreePtConfig, type ThreePtConfig, type ThreePtOverview } from '../challenges/threeptApi';
import { countryName, flagOf } from '../regional/countries';
import { RACK_LABEL } from '../threept/rules';

// Admin → Overview → Games → 3-Point Contest (0382): each game, who's tried
// it and who shoots now, the rounds this week and how they went (made, swishes,
// money balls, which money rack people pick), the Move-point perks, the
// sponsor's deep ball, and the numbers (threept_config) to change.

type Key = keyof ThreePtConfig;
const FIELDS: { key: Key; label: string; decimal?: boolean }[] = [
  { key: 'roundsFree', label: 'Free rounds a day (1 to 5)' },
  { key: 'roundPer', label: 'Move points for another round (100 to 50,000)' },
  { key: 'roundsMax', label: 'Most rounds a day (at least the free ones)' },
  { key: 'secs', label: 'Seconds on the clock (30 to 120)' },
  { key: 'freshSecs', label: 'Fresh legs adds, seconds (0 to 20)' },
  { key: 'green', label: 'The green’s width (0.05 to 0.4 of the meter)', decimal: true },
  { key: 'hotWiden', label: 'Hot hand widens the green, % (0 to 100)' },
  { key: 'hotNeed', label: 'Strength Move points for a Hot hand' },
  { key: 'freshNeed', label: 'Cardio Move points for Fresh legs' },
  { key: 'moneyPts', label: 'A money ball is worth (1 to 5)' },
  { key: 'deepPts', label: 'The sponsor’s deep ball is worth (1 to 10)' },
  { key: 'sponsorDeep', label: 'Deep balls a day from a sponsor visit (0 is off)' },
];

export function ThreePtAdminCard({ onChanged }: { onChanged?: (o: ThreePtOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<ThreePtOverview | null | undefined>(undefined);
  const [form, setForm] = useState<Partial<Record<Key, string>>>({});
  const [saving, setSaving] = useState(false);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  const load = useCallback(() => {
    getThreePtOverview()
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
    const c: Partial<ThreePtConfig> = {};
    for (const f of FIELDS) {
      const v = form[f.key];
      if (v != null && v !== '' && Number.isFinite(Number(v))) c[f.key] = f.decimal ? Number(v) : Math.round(Number(v));
    }
    setSaving(true);
    try {
      await setThreePtConfig(c);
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
  const picks = data?.moneyRackPicks ?? [];
  const pickTotal = picks.reduce((a, b) => a + b, 0);

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>3-Point Contest</Text>
      <HowToPlayAdminLine game="threept" />
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0381_threept_kind.sql and then 0382_threept_contest.sql to see these.</Text>
      ) : (
        <>
          {data.games.length > 0 && (
            <View style={{ gap: 6 }}>
              <Text style={styles.sub}>The games</Text>
              {data.games.map((g) => (
                <View key={g.id} style={styles.game}>
                  <Text style={styles.gameName} numberOfLines={1}>
                    {g.name}
                    {g.live ? ' · live' : ''}
                  </Text>
                  <Text style={styles.label}>
                    {g.countries ? g.countries.map((c) => `${flagOf(c)} ${countryName(c)}`).join(', ') : 'Everyone'} · {g.players} playing
                  </Text>
                </View>
              ))}
            </View>
          )}
          <View style={styles.grid}>
            {stat('ever shot a round', String(data.peopleEver))}
            {stat('rounds ever', data.roundsEver.toLocaleString())}
            {stat('best round', data.bestScore != null ? String(data.bestScore) : '–')}
          </View>
          <Text style={styles.sub}>This week</Text>
          <View style={styles.grid}>
            {stat('shot a round', String(data.people7d))}
            {stat('rounds', data.rounds7d.toLocaleString())}
            {stat('average round', data.avgScore7d != null ? String(data.avgScore7d) : '–')}
          </View>
          <View style={styles.grid}>
            {stat('made', data.madePct7d != null ? `${data.madePct7d}%` : '–')}
            {stat('swishes', data.swishes7d.toLocaleString())}
            {stat('money balls made', data.moneyMade7d.toLocaleString())}
          </View>
          <View style={styles.grid}>
            {stat('rounds opened by Move points', String(data.moveRounds7d))}
            {stat('with a Hot hand', String(data.hot7d))}
            {stat('with Fresh legs', String(data.fresh7d))}
          </View>
          {pickTotal > 0 && (
            <>
              <Text style={styles.sub}>The money rack people pick</Text>
              <Text style={styles.note}>{RACK_LABEL.map((n, i) => `${n} ${Math.round(((picks[i] ?? 0) / pickTotal) * 100)}%`).join(' · ')}</Text>
            </>
          )}
          <Text style={styles.sub}>The sponsor’s deep ball</Text>
          <View style={styles.grid}>
            {stat('earned by a visit', String(data.deep.claimed))}
            {stat('shot', String(data.deep.shot))}
            {stat('made', String(data.deep.made))}
          </View>

          <Text style={styles.sub}>The numbers</Text>
          <Text style={styles.note}>Each round keeps the numbers it was started with; a change applies to the next rounds.</Text>
          {FIELDS.map((f) => (
            <View key={f.key} style={styles.field}>
              <Text style={styles.label}>{f.label}</Text>
              <TextInput
                value={form[f.key] ?? ''}
                onChangeText={(v) => setForm((x) => ({ ...x, [f.key]: v.replace(f.decimal ? /[^0-9.]/g : /[^0-9]/g, '') }))}
                keyboardType={f.decimal ? 'decimal-pad' : 'number-pad'}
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
    game: { gap: 2, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    gameName: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    field: { gap: 4 },
    input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), paddingHorizontal: 10, color: colors.text, fontSize: 15 },
  });
}
