import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { supabase } from '../lib/supabase';

// Admin → Overview → Hound Game → Opening Legends from Hound (0511): the yard's
// signpost (for people who play on this kind of phone), the Kennel's tile (for
// everyone) and Moss's sheet, over the last 30 days. Test accounts left out.

interface Row {
  place: 'yard' | 'kennel' | 'sheet';
  what: string;
  people: number;
  n: number;
  week_people: number;
}
interface Opens {
  players_30d: number;
  rows: Row[];
  came_in: number;
}

async function getLegendsOpens(): Promise<Opens | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_hg_legends_opens_overview');
  if (error) {
    if (/admin_hg_legends_opens_overview/.test(error.message)) return null;
    throw new Error(error.message);
  }
  return data as Opens;
}

const PLACES: { id: Row['place']; label: string }[] = [
  { id: 'yard', label: 'The yard’s signpost' },
  { id: 'kennel', label: 'The Kennel’s tile' },
  { id: 'sheet', label: 'Moss’s sheet (no game)' },
];
const WHAT: [string, string][] = [
  ['seen', 'Saw it'],
  ['tap', 'Tapped'],
  ['game', 'Opened the game'],
  ['download', 'Went to the download'],
  ['site', 'Went to the website'],
  ['story', 'See the story'],
  ['missing', 'Game gone from the phone'],
];

export function LegendsOpensSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [d, setD] = useState<Opens | null | undefined>(undefined);
  useFocusEffect(
    useCallback(() => {
      getLegendsOpens()
        .then(setD)
        .catch(() => setD(null));
    }, []),
  );
  if (d === undefined) return null;
  if (!d) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Opening Legends from Hound</Text>
        <Text style={styles.note}>Not on this server yet (run 0511).</Text>
      </Card>
    );
  }
  const cell = (place: Row['place'], what: string) => d.rows.find((r) => r.place === place && r.what === what);
  const yardTaps = cell('yard', 'tap')?.people ?? 0;
  return (
    <Card style={{ gap: 8 }} elevated={false}>
      <Text style={text.h4}>Opening Legends from Hound</Text>
      <Text style={styles.top}>
        {d.players_30d.toLocaleString()} could see the signpost · {yardTaps.toLocaleString()} tapped it · {d.came_in.toLocaleString()} came in from the Kennel
      </Text>
      <Text style={styles.note}>Last 30 days, people (taps). The signpost shows to people who played in the last 30 days on that kind of phone.</Text>
      {PLACES.map((p) => {
        const rows = WHAT.filter(([w]) => cell(p.id, w));
        return (
          <View key={p.id} style={{ gap: 2 }}>
            <View style={styles.divider} />
            <Text style={styles.head}>{p.label}</Text>
            {rows.length === 0 ? (
              <Text style={styles.note}>Nothing yet.</Text>
            ) : (
              rows.map(([w, label]) => {
                const r = cell(p.id, w)!;
                return (
                  <View key={w} style={styles.row}>
                    <Text style={styles.k}>{label}</Text>
                    <Text style={styles.v}>
                      {r.people.toLocaleString()}
                      {w !== 'seen' ? ` (${r.n.toLocaleString()})` : ''} · {r.week_people.toLocaleString()} this week
                    </Text>
                  </View>
                );
              })
            )}
          </View>
        );
      })}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    top: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    head: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text, marginTop: 4 },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 2 },
    k: { fontSize: 13, color: withAlpha(colors.text, 0.75) },
    v: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: withAlpha(colors.text, 0.15) },
  });
}
