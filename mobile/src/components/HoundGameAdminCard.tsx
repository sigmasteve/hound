import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getHoundGameOverview, setHoundGameLevel, type HoundGameLevel, type HoundGameOverview } from '../admin/houndGameApi';

// Admin → Overview → Games → The hound game (0486): the separate game that
// signs in with a Hound account. Who plays it, who signed up there, and its
// levels, which are added and changed here with no migration.

const FIELDS: { key: keyof Draft; label: string; words?: boolean }[] = [
  { key: 'id', label: 'Id (the game’s own, like bridge)', words: true },
  { key: 'name', label: 'Name', words: true },
  { key: 'sort', label: 'Order' },
  { key: 'moves', label: 'Moves' },
  { key: 'maxScore', label: 'Highest score allowed' },
  { key: 'minSeconds', label: 'Fewest seconds it can take' },
  { key: 'seed', label: 'Fixed deal (blank: a new one a day)' },
];

interface Draft {
  id: string;
  name: string;
  sort: string;
  moves: string;
  maxScore: string;
  minSeconds: string;
  seed: string;
  enabled: boolean;
  isNew: boolean;
}

const draftOf = (l: HoundGameLevel): Draft => ({
  id: l.id,
  name: l.name,
  sort: String(l.sort),
  moves: String(l.moves),
  maxScore: String(l.maxScore),
  minSeconds: String(l.minSeconds),
  seed: l.seed == null ? '' : String(l.seed),
  enabled: l.enabled,
  isNew: false,
});

export function HoundGameAdminCard({ onLoaded }: { onLoaded?: (d: HoundGameOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<HoundGameOverview | null | undefined>(undefined);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(() => {
    getHoundGameOverview()
      .then((d) => {
        setData(d);
        loaded.current?.(d);
      })
      .catch(() => setData(null));
  }, []);
  useFocusEffect(load);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await setHoundGameLevel({
        id: draft.id,
        name: draft.name,
        sort: Number(draft.sort) || 0,
        moves: Number(draft.moves),
        maxScore: Number(draft.maxScore),
        minSeconds: Number(draft.minSeconds) || 0,
        seed: draft.seed === '' ? null : Number(draft.seed),
        enabled: draft.enabled,
      });
      setDraft(null);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (data === undefined) return <ActivityIndicator color={colors.accent} />;
  if (!data) return <Text style={styles.note}>The hound game isn’t on this server yet (run 0486).</Text>;

  const stats: [string, string][] = [
    ['Signed in today / 7 days / ever', `${data.today} / ${data.week} / ${data.players}`],
    ['Signed up in the game', `${data.madeHere}`],
    ['of those, opened Hound since', `${data.madeHereHound}`],
    ['Finished a puzzle, ever', `${data.scored}`],
    ['Puzzles played · won (7 days)', `${data.runs7d.toLocaleString()} · ${data.wins7d.toLocaleString()}`],
    ['of those, Free play (people)', `${data.free7d.toLocaleString()} (${data.freePeople7d})`],
    ['Played on more than one day (7 days)', `${data.cameBack7d}`],
  ];

  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 6 }} elevated={false}>
        {stats.map(([k, v]) => (
          <View key={k} style={styles.stat}>
            <Text style={styles.statK}>{k}</Text>
            <Text style={styles.statV}>{v}</Text>
          </View>
        ))}
      </Card>
      <Card style={{ gap: 8 }} elevated={false}>
        <Text style={text.h4}>Levels</Text>
        {data.levels.map((l) => (
          <Pressable key={l.id} style={styles.row} onPress={() => setDraft(draftOf(l))} accessibilityRole="button" accessibilityLabel={`Change ${l.name}`}>
            <View style={{ flex: 1 }}>
              <Text style={styles.level}>{l.enabled ? l.name : `${l.name} (off)`}</Text>
              <Text style={styles.note}>
                {l.runs === 0
                  ? 'Today’s puzzle: not played yet'
                  : `Today’s puzzle: ${l.players} played · ${l.wins} of ${l.runs} won · average ${(l.avg ?? 0).toLocaleString()} · best ${(l.top ?? 0).toLocaleString()}`}
              </Text>
              {l.freeRuns > 0 && (
                <Text style={styles.note}>
                  {`Free play: ${l.freePlayers} played · ${l.freeRuns.toLocaleString()} rounds · best ${(l.freeTop ?? 0).toLocaleString()}`}
                </Text>
              )}
            </View>
            <Text style={styles.edit}>Edit ›</Text>
          </Pressable>
        ))}
        {!draft && (
          <Button
            label="Add a level"
            small
            onPress={() =>
              setDraft({ id: '', name: '', sort: String(data.levels.length + 1), moves: '', maxScore: '25000', minSeconds: '8', seed: '', enabled: true, isNew: true })
            }
          />
        )}
      </Card>
      {draft && (
        <Card style={{ gap: 8 }} elevated={false}>
          <Text style={text.h4}>{draft.isNew ? 'New level' : draft.name}</Text>
          {FIELDS.filter((f) => f.key !== 'id' || draft.isNew).map((f) => (
            <View key={f.key} style={styles.row}>
              <Text style={[styles.statK, { flex: 1 }]}>{f.label}</Text>
              <TextInput
                value={String(draft[f.key])}
                onChangeText={(t) => setDraft((d) => d && { ...d, [f.key]: f.words ? t : t.replace(/[^0-9]/g, '') })}
                keyboardType={f.words ? 'default' : 'numeric'}
                autoCapitalize={f.key === 'id' ? 'none' : 'sentences'}
                autoCorrect={false}
                style={[styles.input, f.words && { width: 150 }]}
                accessibilityLabel={f.label}
              />
            </View>
          ))}
          <View style={styles.row}>
            <Text style={[styles.statK, { flex: 1 }]}>On</Text>
            <Switch
              value={draft.enabled}
              onValueChange={(v) => setDraft((d) => d && { ...d, enabled: v })}
              trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
            />
          </View>
          <View style={styles.row}>
            <Button label={saving ? 'Saving…' : 'Save'} small disabled={saving || !draft.id || !draft.name || !draft.moves || !draft.maxScore} onPress={() => void save()} />
            <Pressable onPress={() => setDraft(null)} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.edit}>Cancel</Text>
            </Pressable>
          </View>
        </Card>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    level: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    edit: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accent },
    stat: { flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
    statK: { fontSize: 13, color: withAlpha(colors.text, 0.7), flexShrink: 1 },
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
