import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// Admin → Overview → Hound → Daily play Bones (0414): the Bones for the first
// Fetch Trail run and the first Bone Pile pile of the day. The switch, each
// game's amount, and who collects them. Reloads each time Admin comes into view.

export interface DailyPlayGameRow {
  game: 'fetch' | 'bone';
  today: number;
  people7d: number;
  days7d: number;
  bones7d: number;
  peopleEver: number;
}
export interface DailyPlayOverview {
  enabled: boolean;
  fetchBones: number;
  boneBones: number;
  games: DailyPlayGameRow[];
  both7d: number;
  byDay: { day: string; fetch: number; bone: number }[];
}

const num = (v: unknown) => Number(v ?? 0) || 0;

export async function getDailyPlayOverview(): Promise<DailyPlayOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_daily_play_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    enabled: d.enabled === true,
    fetchBones: num(d.fetch_bones),
    boneBones: num(d.bone_bones),
    games: (Array.isArray(d.games) ? d.games : []).map((g: any) => ({
      game: g.game,
      today: num(g.today),
      people7d: num(g.people_7d),
      days7d: num(g.days_7d),
      bones7d: num(g.bones_7d),
      peopleEver: num(g.people_ever),
    })),
    both7d: num(d.both_7d),
    byDay: (Array.isArray(d.by_day) ? d.by_day : []).map((x: any) => ({ day: String(x.day), fetch: num(x.fetch), bone: num(x.bone) })),
  };
}

// The fold's one line: "14 collected in the last day".
export function dailyPlaySummary(d: DailyPlayOverview): string {
  if (!d.enabled) return 'Off';
  const today = d.games.reduce((s, g) => s + g.today, 0);
  const week = d.games.reduce((s, g) => s + g.people7d, 0);
  return `${today} collected in the last day · ${week} this week`;
}

const NAME = { fetch: 'Fetch Trail', bone: 'Bone Pile' } as const;

export function DailyPlayAdminCard({ onLoaded }: { onLoaded?: (d: DailyPlayOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<DailyPlayOverview | null | undefined>(undefined);
  const [amounts, setAmounts] = useState({ fetch: '', bone: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getDailyPlayOverview()
      .then((d) => {
        setData(d);
        if (d) {
          setAmounts({ fetch: String(d.fetchBones), bone: String(d.boneBones) });
          onLoaded?.(d);
        }
      })
      .catch(() => setData(null));
  }, [onLoaded]);
  useFocusEffect(load);

  const save = async (enabled: boolean | null, fetchBones: number | null, boneBones: number | null) => {
    if (!supabase || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_set_daily_play', { p_enabled: enabled, p_fetch_bones: fetchBones, p_bone_bones: boneBones });
    setBusy(false);
    if (error) Alert.alert('Couldn’t save', error.message);
    load();
  };

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Daily play Bones</Text>
      <Text style={styles.small}>
        Bones for the first Fetch Trail run and the first Bone Pile pile someone starts each day, once a game a day. Today&rsquo;s tiles show
        &ldquo;+25 Bones&rdquo; until they&rsquo;re collected.
      </Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.loadError}>Run 0414_daily_play_bones.sql to see these numbers.</Text>
      ) : (
        <>
          <View style={[styles.row, styles.switchRow]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.title}>Pay the daily Bones</Text>
              <Text style={styles.small}>Off stops the payouts and takes the tags off Today.</Text>
            </View>
            <Switch
              value={data.enabled}
              disabled={busy}
              onValueChange={(v) => void save(v, null, null)}
              trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
              accessibilityLabel="Pay the daily Bones"
            />
          </View>
          <View style={[styles.row, { gap: 8 }]}>
            <Text style={styles.title}>Bones a day</Text>
            <View style={styles.inputs}>
              {(['fetch', 'bone'] as const).map((k) => (
                <View key={k} style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.label}>{NAME[k]}</Text>
                  <TextInput
                    value={amounts[k]}
                    onChangeText={(v) => setAmounts({ ...amounts, [k]: v.replace(/[^0-9]/g, '') })}
                    keyboardType="number-pad"
                    style={[styles.input, { color: colors.text, borderColor: withAlpha(colors.text, 0.2) }]}
                    accessibilityLabel={`Bones a day for ${NAME[k]}`}
                  />
                </View>
              ))}
            </View>
            <Button
              label="Save the Bones"
              small
              disabled={busy}
              onPress={() => void save(null, Math.min(1000, num(amounts.fetch)), Math.min(1000, num(amounts.bone)))}
            />
          </View>
          {data.games.map((g) => (
            <View key={g.game} style={styles.row}>
              <Text style={styles.label}>{NAME[g.game]}</Text>
              <Text style={styles.value}>
                {g.today} in the last day · {g.people7d} people this week ({g.days7d} days, {g.bones7d.toLocaleString()} Bones) · {g.peopleEver} ever
              </Text>
            </View>
          ))}
          <View style={styles.row}>
            <Text style={styles.label}>Collected from both games this week</Text>
            <Text style={styles.value}>{data.both7d} people</Text>
          </View>
          {data.byDay.length > 0 && (
            <View style={styles.row}>
              <Text style={styles.label}>By day (Fetch Trail · Bone Pile)</Text>
              {data.byDay.slice(0, 7).map((d) => (
                <Text key={d.day} style={styles.small}>
                  {d.day}: {d.fetch} · {d.bone}
                </Text>
              ))}
            </View>
          )}
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    loadError: { fontSize: 12.5, color: colors.amber },
    row: { gap: 2, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    title: { fontFamily: font.heading, fontSize: 14.5, color: colors.text },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    inputs: { flexDirection: 'row', gap: 10 },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15 },
  });
}
