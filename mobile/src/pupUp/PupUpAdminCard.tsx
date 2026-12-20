import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getHowToStats, howToLine, type HowToStats } from '../components/HowToPlay';
import { searchUsers, type AdminUserSummary } from '../admin/adminApi';
import { LADDER } from './rules';
import { getPupOverview, setPupConfig, setPupTester, type PupOverview } from './pupApi';

// Admin → Overview → Hound → Pup Up (0449). Steve, Dec 2026: "I want to add
// pup up Directly to people to test it before enabling it for everyone". So
// first the testers (search, Add, Remove; admins can always play), then the
// switch that opens it to everyone on 1.3.0, then the numbers and the counts.

const FIELDS: { key: string; label: string }[] = [
  { key: 'free_tries', label: 'Counted tries a day, free' },
  { key: 'try_per', label: 'Another try: Move points each' },
  { key: 'max_tries', label: 'Most counted tries a day' },
  { key: 'rewind_per', label: 'Rewind: strength Move points each' },
  { key: 'fetch_per', label: 'Fetch a tile: cardio Move points each' },
  { key: 'swap_per', label: 'Swap: Move points each' },
  { key: 'max_each', label: 'Most of each a day' },
  { key: 'squirrel_every', label: 'A squirrel every N drops (0 off, 10-1000)' },
  { key: 'squirrel_stay', label: 'Squirrel stays (swipes)' },
  { key: 'chase_pts', label: 'Points for chasing it off' },
  { key: 'golden_bones', label: 'Bones for the day’s first Golden Bone' },
  { key: 'daily_bones', label: 'Daily play Bones (first try a day)' },
];

export function PupUpAdminCard({ onLoaded }: { onLoaded?: (d: PupOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<PupOverview | null | undefined>(undefined);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [howTo, setHowTo] = useState<HowToStats | undefined>(undefined);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<AdminUserSummary[]>([]);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(() => {
    getHowToStats()
      .then((h) => setHowTo(h.pup_up))
      .catch(() => {});
    getPupOverview()
      .then((d) => {
        setData(d);
        const c = d.config ?? {};
        setVals(Object.fromEntries(FIELDS.map((f) => [f.key, c[f.key] == null ? '' : String(c[f.key])])));
        loaded.current?.(d);
      })
      .catch(() => setData(null));
  }, []);
  useFocusEffect(load);

  const save = async (p: Record<string, number | boolean>) => {
    setSaving(true);
    try {
      await setPupConfig(p);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };
  const tester = async (id: string, on: boolean) => {
    setSaving(true);
    try {
      await setPupTester(id, on);
      if (on) {
        setQ('');
        setFound([]);
      }
      load();
    } catch (e) {
      Alert.alert('Couldn’t change that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };
  const search = (t: string) => {
    setQ(t);
    if (t.trim().length < 2) return setFound([]);
    searchUsers(t, 0, 8)
      .then((rows) => setFound(rows))
      .catch(() => setFound([]));
  };

  if (data === undefined) return <ActivityIndicator color={colors.accent} />;
  if (!data) return <Text style={styles.note}>Pup Up isn’t on this server yet (run 0449).</Text>;
  const on = !!data.config?.enabled;
  const testerIds = new Set(data.testers.map((t) => t.userId));
  const peaks = Object.entries(data.peaks7d)
    .map(([lvl, n]) => [Number(lvl), n] as const)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 5)
    .map(([lvl, n]) => `${LADDER[lvl] || lvl} ${n}`)
    .join(' · ');
  const stats: [string, string][] = [
    ['Played today / 7 days / ever', `${data.playersToday} / ${data.playersWeek} / ${data.playersEver}`],
    ['Counted tries today', data.triesToday.toLocaleString()],
    ['Free play games (7 days)', data.free7d.toLocaleString()],
    ['Swipes (7 days)', data.swipes7d.toLocaleString()],
    ['Today’s average / best', `${data.avgScoreToday.toLocaleString()} / ${data.bestScoreToday.toLocaleString()}`],
    ['Highest toy reached (7 days)', peaks || 'none yet'],
    ['Golden Bones made (7 days)', `${data.golden7d} · ${data.goldenBones7d.toLocaleString()} Bones paid`],
    ['Squirrels chased off (7 days)', data.chased7d.toLocaleString()],
    ['Bag used (7 days)', `rewind ${data.specials7d.rewind} · fetch ${data.specials7d.fetch} · swap ${data.specials7d.swap}`],
    ['Came back another day (7 days)', data.cameBack7d.toLocaleString()],
    ['Waves · dares (7 days)', `${data.waves7d} · ${data.dares7d}`],
    ['“Passed you” pushes · opened (7 days)', `${data.passPushes7d} · ${data.pushOpens7d}`],
    ['Daily play Bones paid (7 days)', data.dailyBones7d.toLocaleString()],
  ];

  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 8 }} elevated={false}>
        <Text style={text.h4}>Testers</Text>
        <Text style={styles.note}>
          {on
            ? 'Open to everyone on 1.3.0, so this list doesn’t matter right now.'
            : 'Only these people (and admins) see Pup Up, on 1.3.0: in the Kennel, the Hound tab, Today’s hound row and the yard’s toy box.'}
        </Text>
        {data.testers.length === 0 && <Text style={styles.note}>No testers yet.</Text>}
        {data.testers.map((t) => (
          <View key={t.userId} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.statV}>{t.name || 'Someone'}</Text>
              <Text style={styles.note}>
                {t.tries > 0 ? `${t.tries} game${t.tries === 1 ? '' : 's'}${t.best != null ? ` · best ${t.best.toLocaleString()}` : ''}` : 'Hasn’t played yet'}
              </Text>
            </View>
            <Pressable onPress={() => void tester(t.userId, false)} disabled={saving} accessibilityRole="button" accessibilityLabel={`Remove ${t.name}`}>
              <Text style={styles.remove}>Remove</Text>
            </Pressable>
          </View>
        ))}
        <TextInput
          value={q}
          onChangeText={search}
          placeholder="Add a tester: name, username or email"
          placeholderTextColor={withAlpha(colors.text, 0.4)}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.input, { width: '100%', textAlign: 'left' }]}
          accessibilityLabel="Search for a tester"
        />
        {found.map((u) => (
          <View key={u.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.statV}>{u.name || u.displayName}</Text>
              <Text style={styles.note} numberOfLines={1}>
                {u.email}
              </Text>
            </View>
            {testerIds.has(u.id) ? (
              <Text style={styles.note}>Added</Text>
            ) : (
              <Button label="Add" small disabled={saving} onPress={() => void tester(u.id, true)} />
            )}
          </View>
        ))}
      </Card>

      <Card style={{ gap: 8 }} elevated={false}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={text.h4}>Open to everyone</Text>
            <Text style={styles.note}>Off: testers and admins only. On: everyone on 1.3.0.</Text>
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
              onChangeText={(t) => setVals((v) => ({ ...v, [f.key]: t.replace(/[^0-9]/g, '') }))}
              keyboardType="numeric"
              style={styles.input}
              accessibilityLabel={f.label}
            />
          </View>
        ))}
        <Button
          label={saving ? 'Saving…' : 'Save the numbers'}
          small
          disabled={saving}
          onPress={() => void save(Object.fromEntries(FIELDS.filter((f) => vals[f.key] !== '').map((f) => [f.key, Number(vals[f.key])])))}
        />
      </Card>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    remove: { fontSize: 13, fontFamily: font.headingSemibold, color: '#d1423a' },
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
