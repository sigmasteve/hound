import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getFetchOverview, setFetchConfig, type FetchOverview } from '../fetchTrail/fetchApi';

// Admin → Overview → Hound → Fetch Trail (0325): who runs, how far, the
// gear used, and the Golden Bones (Steve: "a good use to see if folks use
// bones"): how many, by how many people, the Bones they cost, how much
// further those runs went, and the Bones packs opened and bought from a
// run. Then the Trail shop's sales, and the switch and gear rates.
export function FetchTrailAdminCard({ onLoaded }: { onLoaded?: (d: FetchOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<FetchOverview | null | undefined>(undefined);
  const [rates, setRates] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(() => {
    getFetchOverview().then((d) => {
      setData(d);
      if (d) {
        setRates({ board_per: String(d.config.boardPer), rocket_per: String(d.config.rocketPer), jump_per: String(d.config.jumpPer), magnet_per: String(d.config.magnetPer) });
        loaded.current?.(d);
      }
    });
  }, []);
  useFocusEffect(load);

  const save = async (p: Parameters<typeof setFetchConfig>[0]) => {
    setSaving(true);
    try {
      await setFetchConfig(p);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (data === undefined) return <ActivityIndicator color={colors.accent} />;
  if (data === null)
    return (
      <Card elevated={false}>
        <Text style={styles.warn}>Run 0325_fetch_trail.sql to see these numbers.</Text>
      </Card>
    );
  const rows: [string, string][] = [
    ['Ran Fetch Trail, ever', `${data.tried}`],
    ['This week', `${data.people7d} people · ${data.runs7d} runs · ${data.avgMeters7d.toLocaleString()} m on average · best ${data.bestMeters7d.toLocaleString()} m`],
    ['Score this week', `${data.avgScore7d.toLocaleString()} on average · best ${data.bestScore7d.toLocaleString()}`],
    ['Golden Bones this week', `${data.golden7d} by ${data.goldenPeople7d} ${data.goldenPeople7d === 1 ? 'person' : 'people'} · ${data.goldenBones7d.toLocaleString()} Bones`],
    ['Runs with Golden Bones went', `${data.goldenExtraMeters7d >= 0 ? '+' : ''}${data.goldenExtraMeters7d.toLocaleString()} m on average`],
    ['Bones packs from a run', `${data.packsOpen7d} opened · ${data.packsBought7d} bought`],
    ['Gear used this week', `Hoverboards ${data.gear7d.board} · Rockets ${data.gear7d.rocket} · Spring paws ${data.gear7d.jump} · Magnets ${data.gear7d.magnet}`],
    ['Trail shop this week', `${data.shopBones7d.toLocaleString()} Bones`],
    ['Most owned', data.shopTop.length ? data.shopTop.map((x) => `${x.name} ${x.owners}`).join(' · ') : '–'],
  ];
  const field = (key: string, label: string) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={rates[key] ?? ''} onChangeText={(v) => setRates((r) => ({ ...r, [key]: v.replace(/[^0-9]/g, '') }))} keyboardType="number-pad" style={styles.input} accessibilityLabel={label} />
    </View>
  );
  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Fetch Trail</Text>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
      <View style={styles.switchRow}>
        <Text style={[styles.value, { flex: 1 }]}>Fetch Trail is open</Text>
        <Switch value={data.config.enabled} disabled={saving} onValueChange={(v) => save({ enabled: v })} accessibilityLabel="Fetch Trail is open" />
      </View>
      <Text style={styles.label}>Gear: Move points for one of each (today's bag, 5 of each at most)</Text>
      {field('board_per', 'Hoverboard: Move points')}
      {field('rocket_per', 'Rocket: Move points')}
      {field('jump_per', 'Spring paws: strength Move points')}
      {field('magnet_per', 'Treat magnet: cardio Move points')}
      <Button
        label="Save gear rates"
        small
        disabled={saving}
        onPress={() => save({ board_per: Number(rates.board_per), rocket_per: Number(rates.rocket_per), jump_per: Number(rates.jump_per), magnet_per: Number(rates.magnet_per) })}
      />
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    warn: { fontSize: 14, color: colors.amber },
    row: { gap: 2 },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    field: { gap: 4 },
    input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15), paddingHorizontal: 10, color: colors.text, fontSize: 15 },
  });
}
