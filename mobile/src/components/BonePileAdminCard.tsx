import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getBoneOverview, setBoneConfig, type BoneOverview } from '../bonePile/bonePileApi';
import { getHowToStats, howToLine, type HowToStats } from './HowToPlay';

// Admin → Overview → Hound → Bone Pile (0390): who plays, piles cleared, the
// special-ups used, Golden Bones and the Bones they cost, the friends parts
// (asks, gifts, waves, dares, passes) and the pack piles; then the switch
// (off until on) and the numbers.

// The numbers Admin can change, in bone_config's names.
const FIELDS: { key: string; label: string }[] = [
  { key: 'time_1_s', label: 'Pile 1 (Easy): seconds on the clock' },
  { key: 'time_2_s', label: 'Pile 2 (Medium): seconds on the clock' },
  { key: 'time_s', label: 'Pile 3 (Hard): seconds on the clock' },
  // 0395: how many tile types each pile is dealt from (9 to 36; 36 is the
  // full set, the 34 and the seasons and treats).
  { key: 'types_1', label: 'Pile 1 (Easy): tile types (9-36)' },
  { key: 'types_2', label: 'Pile 2 (Medium): tile types (9-36)' },
  { key: 'types_3', label: 'Pile 3 (Hard) and free play: tile types (9-36)' },
  { key: 'combo_s', label: 'Combo window (s)' },
  { key: 'pair_pts', label: 'Points a pair' },
  { key: 'combo_cap', label: 'Top combo (×)' },
  { key: 'sec_pts', label: 'Points a second left' },
  { key: 'sniff_per', label: 'Sniff: Move points each' },
  { key: 'dig_per', label: 'Dig: Move points each' },
  { key: 'rewind_per', label: 'Rewind: strength Move points each' },
  { key: 'fetch_per', label: 'Fetch: cardio Move points each' },
  { key: 'zoomies_at', label: 'Zoomies: Move points' },
  { key: 'max_each', label: 'Most of each a day' },
  { key: 'zoomies_s', label: 'Zoomies: seconds added' },
  { key: 'free_shuffles', label: 'Free shuffles a pile when no pair is left (0-5)' },
  { key: 'golden_s', label: 'Golden Bone or a friend’s Dig: seconds added' },
  { key: 'pack_goal', label: 'Pack pile: pairs a week' },
];

// A read's other numbers, as rows ("cleared_today" → "Cleared today").
function label(k: string) {
  const s = k.replace(/_/g, ' ');
  return s[0].toUpperCase() + s.slice(1);
}
function rowsOf(o: Record<string, any>, skip: Set<string>): [string, string][] {
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(o)) {
    if (skip.has(k) || v == null) continue;
    if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') out.push([label(k), typeof v === 'number' ? v.toLocaleString() : String(v)]);
    else if (typeof v === 'object' && !Array.isArray(v)) {
      const parts = Object.entries(v)
        .filter(([, x]) => typeof x === 'number' || typeof x === 'string')
        .map(([a, x]) => `${label(a).toLowerCase()} ${typeof x === 'number' ? x.toLocaleString() : x}`);
      if (parts.length) out.push([label(k), parts.join(' · ')]);
    } else if (Array.isArray(v) && v.length && typeof v[0] === 'object') {
      out.push([label(k), v.slice(0, 5).map((x: any) => `${x.name ?? x.kind ?? ''} ${x.pairs ?? x.n ?? x.count ?? ''}`.trim()).join(' · ')]);
    }
  }
  return out;
}

export function BonePileAdminCard({ onLoaded }: { onLoaded?: (d: BoneOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<BoneOverview | null | undefined>(undefined);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [prices, setPrices] = useState('');
  const [saving, setSaving] = useState(false);
  const [howTo, setHowTo] = useState<HowToStats | undefined>(undefined);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(() => {
    getHowToStats().then((h) => setHowTo(h.bone_pile));
    getBoneOverview().then((d) => {
      setData(d);
      if (d) {
        const c = d.config ?? {};
        setVals(Object.fromEntries(FIELDS.map((f) => [f.key, c[f.key] == null ? '' : String(c[f.key])])));
        setPrices(Array.isArray(c.golden_prices) ? c.golden_prices.join(', ') : '');
        loaded.current?.(d);
      }
    });
  }, []);
  useFocusEffect(load);

  const save = async (p: Record<string, unknown>) => {
    setSaving(true);
    try {
      await setBoneConfig(p);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (data === undefined) return <ActivityIndicator color={colors.accent} />;
  if (!data) return <Text style={styles.note}>Bone Pile’s numbers aren’t on this server yet (run 0390).</Text>;
  const on = !!data.config?.enabled;
  const stats = rowsOf(data.raw, new Set(['config', 'piles_today']));
  // Today's three piles (0393): who played each, cleared it, the average best.
  const piles: any[] = Array.isArray(data.raw.piles_today) ? data.raw.piles_today : [];

  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 8 }} elevated={false}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={text.h4}>Bone Pile is open</Text>
            <Text style={styles.note}>Shows in the Kennel on 1.3.0 while on.</Text>
          </View>
          <Switch
            value={on}
            disabled={saving}
            onValueChange={(v) => void save({ enabled: v })}
            trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
            ios_backgroundColor={withAlpha(colors.text, 0.3)}
          />
        </View>
        {howTo && <Text style={styles.note}>How to play: {howToLine(howTo)}</Text>}
      </Card>
      {piles.length > 0 && (
        <Card style={{ gap: 4 }} elevated={false}>
          <Text style={text.h4}>Today’s piles</Text>
          {piles.map((x) => (
            <Text key={x.level} style={styles.note}>
              {`Pile ${x.level} (${String(x.shape).split(':')[0].replace('+', ' tall')}, ${x.tiles} tiles): ${x.players} played, ${x.cleared} cleared, average best ${Number(x.avg).toLocaleString()}`}
            </Text>
          ))}
        </Card>
      )}
      <Card style={{ gap: 6 }} elevated={false}>
        {stats.map(([k, v]) => (
          <View key={k} style={styles.stat}>
            <Text style={styles.statK}>{k}</Text>
            <Text style={styles.statV}>{v}</Text>
          </View>
        ))}
      </Card>
      <Card style={{ gap: 8 }} elevated={false}>
        <Text style={text.h4}>The numbers</Text>
        {FIELDS.map((f) => (
          <View key={f.key} style={styles.row}>
            <Text style={[styles.statK, { flex: 1 }]}>{f.label}</Text>
            <TextInput
              value={vals[f.key] ?? ''}
              onChangeText={(t) => setVals((v) => ({ ...v, [f.key]: t.replace(/[^0-9.]/g, '') }))}
              keyboardType="numeric"
              style={styles.input}
              accessibilityLabel={f.label}
            />
          </View>
        ))}
        <View style={styles.row}>
          <Text style={[styles.statK, { flex: 1 }]}>Golden Bone prices</Text>
          <TextInput value={prices} onChangeText={setPrices} style={[styles.input, { width: 150 }]} accessibilityLabel="Golden Bone prices" />
        </View>
        <Button
          label={saving ? 'Saving…' : 'Save the numbers'}
          small
          disabled={saving}
          onPress={() =>
            void save({
              ...Object.fromEntries(FIELDS.filter((f) => vals[f.key] !== '').map((f) => [f.key, Number(vals[f.key])])),
              golden_prices: prices
                .split(/[^0-9]+/)
                .filter(Boolean)
                .map(Number),
            })
          }
        />
      </Card>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    stat: { flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
    statK: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    statV: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text, flexShrink: 1, textAlign: 'right' },
    input: {
      width: 90,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.2),
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 6,
      color: colors.text,
      textAlign: 'right',
    },
  });
}
