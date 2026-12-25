import React, { useCallback, useMemo, useState } from 'react';
import { Alert, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import {
  getHoundGameBosses,
  newHoundGameBossVisit,
  setHoundGameBoss,
  type HoundGameBoss,
  type HoundGameBosses,
} from '../admin/houndGameApi';

// Admin → Overview → Hound Game → World boss (0503): a boss's visits, each a few
// days with its own count (Old Thunder at New Year's first). Every ring by
// anyone comes off one bar; the reward is the game's own, once a visit.

const NAMES: Record<string, string> = { thunder: 'Old Thunder' };

const pad = (n: number) => String(n).padStart(2, '0');
// This phone's time, "2026-12-31 00:00".
const toLocal = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocal = (s: string): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const FIELDS: [keyof Draft, string, boolean][] = [
  ['startsAt', 'Starts (this phone’s time)', true],
  ['endsAt', 'Ends', true],
  ['perPlayer', 'Strength a player', false],
  ['floor', 'Lowest strength', false],
];

interface Draft {
  startsAt: string;
  endsAt: string;
  perPlayer: string;
  floor: string;
}
const draftOf = (b: HoundGameBoss): Draft => ({
  startsAt: toLocal(b.startsAt),
  endsAt: toLocal(b.endsAt),
  perPlayer: String(b.perPlayer),
  floor: String(b.floor),
});

export function HoundGameBossSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [bosses, setBosses] = useState<HoundGameBosses | null | undefined>(undefined);
  const [fresh, setFresh] = useState<(Draft & { boss: string }) | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    getHoundGameBosses()
      .then((b) => {
        setBosses(b);
        setDrafts(Object.fromEntries((b?.visits ?? []).map((x) => [x.id, draftOf(x)])));
      })
      .catch(() => setBosses(null));
  }, []);
  useFocusEffect(load);

  if (bosses === undefined) return null;
  if (!bosses) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>World boss</Text>
        <Text style={styles.note}>Not on this server yet (run 0503).</Text>
      </Card>
    );
  }

  const save = async (id: string, p: Parameters<typeof setHoundGameBoss>[1]) => {
    setSaving(true);
    try {
      await setHoundGameBoss(id, p);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const sw = (value: boolean, onChange: (v: boolean) => void) => (
    <Switch
      value={value}
      disabled={saving}
      onValueChange={onChange}
      trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
      ios_backgroundColor={withAlpha(colors.text, 0.3)}
    />
  );

  const makeVisit = async () => {
    if (!fresh) return;
    const startsAt = fromLocal(fresh.startsAt);
    const endsAt = fromLocal(fresh.endsAt);
    if (!startsAt || !endsAt) {
      Alert.alert('Check the dates', 'Write them like 2027-02-14 00:00.');
      return;
    }
    setSaving(true);
    try {
      await newHoundGameBossVisit({
        boss: fresh.boss,
        startsAt,
        endsAt,
        perPlayer: Number(fresh.perPlayer) || 60,
        floor: Number(fresh.floor) || 300,
      });
      setFresh(null);
      load();
    } catch (e) {
      Alert.alert('Couldn’t make it', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const live = bosses.visits.filter((b) => !b.ended);
  const past = bosses.visits.filter((b) => b.ended);

  return (
    <>
      {live.map((b) => {
        const d = drafts[b.id] ?? draftOf(b);
        const set = (k: keyof Draft, v: string) => setDrafts((all) => ({ ...all, [b.id]: { ...d, [k]: v } }));
        const changed = JSON.stringify(d) !== JSON.stringify(draftOf(b));
        const pct = Math.round(b.left * 100);
        const stats: [string, string][] = [
          [b.beatenAt ? 'Beaten' : 'Left of him', b.beatenAt ? new Date(b.beatenAt).toLocaleString() : `${pct}%`],
          ['Rings · strength', `${b.total.toLocaleString()} · ${b.strength.toLocaleString()}`],
          ['Players · played today (New York)', `${b.players} · ${b.playedToday}`],
          ['Batches · rings for fun (past the day)', `${b.batches.toLocaleString()} · ${b.forFun.toLocaleString()}`],
        ];
        if (b.testRings > 0) stats.push(['of the rings, test ones', b.testRings.toLocaleString()]);
        const offTesters = () =>
          Alert.alert(
            'Open it to everyone?',
            b.testRings > 0
              ? `The ${b.testRings.toLocaleString()} test rings are cleared, so the real weekend starts from nothing. Real players’ rings stay.`
              : 'Everyone can play once it starts.',
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Open it',
                onPress: () => void save(b.id, { testersOnly: false }),
              },
            ],
          );
        const submit = () => {
          const startsAt = fromLocal(d.startsAt);
          const endsAt = fromLocal(d.endsAt);
          if (!startsAt || !endsAt) {
            Alert.alert('Check the dates', 'Write them like 2026-12-31 00:00.');
            return;
          }
          void save(b.id, {
            startsAt,
            endsAt,
            perPlayer: Number(d.perPlayer) || undefined,
            floor: Number(d.floor) || undefined,
          });
        };
        return (
          <Card key={b.id} style={{ gap: 8 }} elevated={false}>
            <Text style={text.h4}>{`World boss: ${NAMES[b.boss] ?? b.boss}`}</Text>
            <Text style={styles.note}>{`${b.id} · ${b.onNow ? 'on now' : b.enabled ? 'on, not started' : 'off'}`}</Text>
            {b.warning && <Text style={[styles.note, styles.warn]}>{b.warning}</Text>}
            <View style={styles.bar} accessibilityLabel={`${pct}% of him left`}>
              <View style={[styles.fill, { width: `${pct}%` }]} />
            </View>
            <View style={styles.row}>
              <Text style={[styles.statK, { flex: 1 }]}>On</Text>
              {sw(b.enabled, (v) => void save(b.id, { enabled: v }))}
            </View>
            <View style={styles.row}>
              <Text style={[styles.statK, { flex: 1 }]}>Testers only (admins and test accounts, from now)</Text>
              {sw(b.testersOnly, (v) => (v ? void save(b.id, { testersOnly: true }) : offTesters()))}
            </View>
            <Text style={styles.note}>
              Turning testers only off clears the test rings. Testers can play before the start while it’s on.
            </Text>
            {FIELDS.map(([k, label, words]) => (
              <View key={k} style={styles.row}>
                <Text style={[styles.statK, { flex: 1 }]}>{label}</Text>
                <TextInput
                  value={d[k]}
                  onChangeText={(t) => set(k, words ? t : t.replace(/[^0-9]/g, ''))}
                  keyboardType={words ? 'default' : 'numeric'}
                  autoCorrect={false}
                  autoCapitalize="none"
                  style={[styles.input, words && { width: 150 }]}
                  accessibilityLabel={label}
                />
              </View>
            ))}
            <Text style={styles.note}>
              Strength is the larger of the two: strength a player × players, or the lowest. Lowering it to the rings
              already in beats him at once; once beaten he stays beaten.
            </Text>
            {changed && <Button label={saving ? 'Saving…' : 'Save'} small disabled={saving} onPress={submit} />}
            {stats.map(([k, v]) => (
              <View key={k} style={styles.stat}>
                <Text style={styles.statK}>{k}</Text>
                <Text style={styles.statV}>{v}</Text>
              </View>
            ))}
            {new Date(b.startsAt).getTime() <= Date.now() && (
              <Button
                label="End now"
                small
                disabled={saving}
                onPress={() =>
                  Alert.alert(
                    'End this visit now?',
                    'He goes home. Everyone keeps what they did; nothing more counts.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'End now', style: 'destructive', onPress: () => void save(b.id, { endNow: true }) },
                    ],
                  )
                }
              />
            )}
          </Card>
        );
      })}
      <Card style={{ gap: 8 }} elevated={false}>
        <Text style={text.h4}>World boss visits</Text>
        {fresh ? (
          <>
            <View style={styles.row}>
              {bosses.bosses.map((k) => (
                <Button
                  key={k}
                  label={NAMES[k] ?? k}
                  small
                  variant={fresh.boss === k ? 'primary' : 'secondary'}
                  onPress={() => setFresh({ ...fresh, boss: k })}
                />
              ))}
            </View>
            {FIELDS.map(([k, label, words]) => (
              <View key={k} style={styles.row}>
                <Text style={[styles.statK, { flex: 1 }]}>{label}</Text>
                <TextInput
                  value={fresh[k]}
                  onChangeText={(t) => setFresh({ ...fresh, [k]: words ? t : t.replace(/[^0-9]/g, '') })}
                  keyboardType={words ? 'default' : 'numeric'}
                  autoCorrect={false}
                  autoCapitalize="none"
                  style={[styles.input, words && { width: 150 }]}
                  accessibilityLabel={label}
                />
              </View>
            ))}
            <Text style={styles.note}>It starts off and testers only, from nothing.</Text>
            <View style={styles.row}>
              <Button
                label={saving ? 'Making…' : 'Make the visit'}
                small
                variant="primary"
                disabled={saving}
                onPress={() => void makeVisit()}
              />
              <Button label="Cancel" small onPress={() => setFresh(null)} />
            </View>
          </>
        ) : (
          <Button
            label="New visit"
            small
            onPress={() => {
              const start = new Date();
              start.setDate(start.getDate() + 7);
              start.setHours(0, 0, 0, 0);
              const end = new Date(start);
              end.setDate(end.getDate() + 4);
              setFresh({
                boss: bosses.bosses[0] ?? 'thunder',
                startsAt: toLocal(start.toISOString()),
                endsAt: toLocal(end.toISOString()),
                perPlayer: '60',
                floor: '300',
              });
            }}
          />
        )}
        {past.length > 0 && <Text style={styles.statK}>Past visits</Text>}
        {past.map((b) => (
          <View key={b.id} style={styles.stat}>
            <Text style={styles.statK}>
              {`${NAMES[b.boss] ?? b.boss} · ${new Date(b.startsAt).toLocaleDateString()} to ${new Date(b.endsAt).toLocaleDateString()}`}
            </Text>
            <Text style={styles.statV}>
              {`${b.players} players · ${b.total.toLocaleString()} rings · ${b.beatenAt ? 'beaten' : 'went home'}`}
            </Text>
          </View>
        ))}
      </Card>
    </>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    stat: { flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
    statK: { fontSize: 13, color: withAlpha(colors.text, 0.7), flexShrink: 1 },
    statV: {
      fontSize: 13,
      fontFamily: font.headingSemibold,
      color: colors.text,
      flexShrink: 1,
      textAlign: 'right',
    },
    warn: { color: '#c77700' },
    bar: {
      height: 10,
      borderRadius: 5,
      backgroundColor: withAlpha(colors.text, 0.12),
      overflow: 'hidden',
    },
    fill: { height: 10, borderRadius: 5, backgroundColor: colors.accent },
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
