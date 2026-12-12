import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { HowToPlayAdminLine } from './HowToPlay';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { DUNK_CONFIG_KEYS, getDunkOverview, setDunkConfig, type DunkConfig, type DunkOverview } from '../challenges/dunkApi';
import { dunkDef } from '../dunk/rules';

// Admin → Overview → Games → Hound Dunk (0384): each game (Global or anyone's),
// who's tried it and who dunks now, the rounds this week, each dunk tried,
// made and its average, perfect take-offs, the dunk of the day, the
// Move-point perks, the sponsor's car, and the numbers (dunk_config) to
// change.

type Key = keyof DunkConfig;
const FIELDS: { key: Key; label: string; decimal?: boolean }[] = DUNK_CONFIG_KEYS.map(([key, , , label]) => ({ key, label, decimal: key === 'hopsMult' || key === 'dayMult' }));

export function DunkAdminCard({ onChanged }: { onChanged?: (o: DunkOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<DunkOverview | null | undefined>(undefined);
  const [form, setForm] = useState<Partial<Record<Key, string>>>({});
  const [saving, setSaving] = useState(false);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  const load = useCallback(() => {
    getDunkOverview()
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
    const c: Partial<DunkConfig> = {};
    for (const f of FIELDS) {
      const v = form[f.key];
      if (v != null && v !== '' && Number.isFinite(Number(v))) c[f.key] = f.decimal ? Number(v) : Math.round(Number(v));
    }
    setSaving(true);
    try {
      await setDunkConfig(c);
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
      <Text style={text.h4}>Hound Dunk</Text>
      <HowToPlayAdminLine game="dunk" />
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0383_dunk_kind.sql and then 0384_dunk_contest.sql to see these.</Text>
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
                    {g.global ? 'Global' : 'Friends or community'} · {g.players} playing
                  </Text>
                </View>
              ))}
            </View>
          )}
          <View style={styles.grid}>
            {stat('ever dunked', String(data.peopleEver))}
            {stat('rounds ever', data.roundsEver.toLocaleString())}
            {stat('best round', data.bestScore != null ? String(data.bestScore) : '–')}
          </View>
          <Text style={styles.sub}>This week</Text>
          <View style={styles.grid}>
            {stat('dunked', String(data.people7d))}
            {stat('rounds', data.rounds7d.toLocaleString())}
            {stat('average round', data.avgScore7d != null ? String(data.avgScore7d) : '–')}
          </View>
          <View style={styles.grid}>
            {stat('perfect take-offs', data.perfectTakes7d.toLocaleString())}
            {stat('dunks of the day, ever', data.dayTries7d.toLocaleString())}
            {stat('with Big hops', String(data.hops7d))}
            {stat('with Hang time', String(data.hang7d))}
          </View>
          {data.byDunk.length > 0 && (
            <>
              <Text style={styles.sub}>The dunks (tried · made · average points)</Text>
              {data.byDunk.map((x) => (
                <Text key={x.dunk} style={styles.note}>
                  {dunkDef(x.dunk).name}: {x.tried.toLocaleString()} · {x.tried ? Math.round((x.made / x.tried) * 100) : 0}% made{x.avgPts != null ? ` · ${x.avgPts}` : ''}
                </Text>
              ))}
            </>
          )}
          <Text style={styles.sub}>The sponsor’s car</Text>
          <View style={styles.grid}>
            {stat('parked by a visit', String(data.car.visits))}
            {stat('jumps', String(data.car.jumps))}
            {stat('made over it', String(data.car.made))}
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
