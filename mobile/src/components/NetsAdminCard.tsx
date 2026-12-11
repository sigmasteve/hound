import React, { useCallback, useMemo, useRef, useState } from 'react';
import { HowToPlayAdminLine } from './HowToPlay';
import { ActivityIndicator, Alert, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getNetsOverview, setNetsConfig, type NetsConfig, type NetsOverview } from '../challenges/netsApi';
import { countryName, flagOf } from '../regional/countries';
import { LESSONS } from '../nets/lessons';

// Admin → Overview → Games → Cricket Nets (0375): each game with Training
// on or off and who it's for (a Nets for India first, Steve: "let them
// validate it first"), who batted, the overs this week and what happened
// in them, by country, each lesson seen and closed, how many went on to a
// real match (a team Cricket challenge joined after their first over), the
// prize Bones, and the numbers (nets_config) to change.

type Key = keyof NetsConfig;
const FIELDS: { key: Key; label: string }[] = [
  { key: 'oversFree', label: 'Free overs a day (1 to 6)' },
  { key: 'overPer', label: 'Move points for another over (100 to 50,000)' },
  { key: 'oversMax', label: 'Most overs a day (1 to 10, at least the free ones)' },
  { key: 'wicketCost', label: 'A wicket takes off, batting (0 to 30)' },
  { key: 'bowlBase', label: 'A bowling over starts at (0 to 100)' },
  { key: 'bowlWicket', label: 'A wicket adds, bowling (0 to 50)' },
  { key: 'superMult', label: 'The super over counts × (1 to 5)' },
  { key: 'strengthPower', label: 'Strength Move points for power (100 to 20,000)' },
  { key: 'cardioSteady', label: 'Cardio Move points for a steady eye (100 to 20,000)' },
  { key: 'steadyPct', label: 'A steady eye takes off the timing, % (0 to 60)' },
];

const OUTCOME_LABEL: [string, string][] = [
  ['6', 'sixes'],
  ['4', 'fours'],
  ['2', 'twos'],
  ['1', 'singles'],
  ['0', 'dot balls'],
  ['W', 'wickets'],
];

export function NetsAdminCard({ onChanged }: { onChanged?: (o: NetsOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<NetsOverview | null | undefined>(undefined);
  const [form, setForm] = useState<Partial<Record<Key, string>>>({});
  const [saving, setSaving] = useState(false);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  const load = useCallback(() => {
    getNetsOverview()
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
    const c: Partial<NetsConfig> = {};
    for (const f of FIELDS) {
      const v = form[f.key];
      if (v != null && v !== '' && Number.isFinite(Number(v))) c[f.key] = Math.round(Number(v));
    }
    setSaving(true);
    try {
      await setNetsConfig(c);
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
      <Text style={text.h4}>Cricket Nets</Text>
      <HowToPlayAdminLine game="nets" />
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0374_cricket_nets_kind.sql and then 0375_cricket_nets.sql to see these.</Text>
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
                    {g.countries ? g.countries.map((c) => `${flagOf(c)} ${countryName(c)}`).join(', ') : 'Everyone'} · Training {g.training ? 'on' : 'off'} · {g.played} of {g.players} batted
                  </Text>
                </View>
              ))}
              <Text style={styles.note}>Training is switched on each game’s page (the Cricket Nets card).</Text>
            </View>
          )}
          <View style={styles.grid}>
            {stat('ever joined', String(data.players))}
            {stat('ever batted', String(data.playedEver))}
            {stat('went on to a match', String(data.toAMatch))}
          </View>
          <Text style={styles.sub}>This week</Text>
          <View style={styles.grid}>
            {stat('batted', String(data.players7d))}
            {stat('overs', data.overs7d.toLocaleString())}
            {stat('bowling overs', String(data.bowlOvers7d))}
          </View>
          <View style={styles.grid}>
            {stat('average runs an over', data.avgOverRuns7d != null ? String(data.avgOverRuns7d) : '–')}
            {stat('overs opened by Move points', String(data.moveOvers7d))}
            {stat('good leaves', String(data.left7d))}
          </View>
          <View style={styles.grid}>
            {OUTCOME_LABEL.slice(0, 3).map(([k, l]) => (
              <React.Fragment key={k}>{stat(l, (data.outcomes7d[k] ?? 0).toLocaleString())}</React.Fragment>
            ))}
          </View>
          <View style={styles.grid}>
            {OUTCOME_LABEL.slice(3).map(([k, l]) => (
              <React.Fragment key={k}>{stat(l, (data.outcomes7d[k] ?? 0).toLocaleString())}</React.Fragment>
            ))}
          </View>
          {Object.keys(data.byCountry).length > 0 && (
            <>
              <Text style={styles.sub}>Who batted, by country</Text>
              <Text style={styles.note}>
                {Object.entries(data.byCountry)
                  .sort((a, b) => b[1] - a[1])
                  .map(([c, n]) => (c === '??' ? `Unknown ${n}` : `${flagOf(c)} ${countryName(c)} ${n}`))
                  .join(' · ')}
              </Text>
            </>
          )}
          <Text style={styles.sub}>The lessons (Training on): seen, then closed</Text>
          <Text style={styles.note}>
            {(Object.keys(LESSONS) as (keyof typeof LESSONS)[])
              .map((k) => `${LESSONS[k].title} ${data.lessons[k]?.seen ?? 0} / ${data.lessons[k]?.closed ?? 0}`)
              .join(' · ')}
          </Text>
          <View style={styles.grid}>{stat('prize Bones paid, ever', data.prizeBonesAll.toLocaleString())}</View>

          <Text style={styles.sub}>The numbers</Text>
          <Text style={styles.note}>Each over keeps the numbers it was played with; a change applies to the next overs.</Text>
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
    game: { gap: 2, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    gameName: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    field: { gap: 4 },
    input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), paddingHorizontal: 10, color: colors.text, fontSize: 15 },
  });
}
