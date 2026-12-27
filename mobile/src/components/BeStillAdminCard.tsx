import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getMusicOverview, getStillOverview, setStillConfig, type StillOverview } from '../still/stillApi';
import { SOUNDS, sessionName } from '../still/sessions';

const PLACE: Record<string, string> = { move: 'Move → Start a session', ring: 'The Move ring' };
const VOICE: Record<string, string> = { spoken: 'Spoken', words: 'Words only', off: 'Off' };
const NUMBERS: [string, string][] = [
  ['min_seconds', 'Seconds for a session to count'],
  ['max_seconds', 'Most seconds one session counts'],
];

const picks = (o: Record<string, number>, name: (k: string) => string) => {
  const e = Object.entries(o).sort((a, b) => b[1] - a[1]);
  return e.length ? e.map(([k, n]) => `${name(k)} ${n}`).join(' · ') : 'Nothing yet';
};

// Admin → Overview → Fitness → Be still (0472, S6): who winds down and
// sleeps with Hound, which sessions, voices, sounds and timers, how many
// played on with the phone locked, and the switch. Test accounts left out.
export function BeStillAdminCard({ onLoaded }: { onLoaded?: (d: StillOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<StillOverview | null | undefined>(undefined);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [music, setMusic] = useState<{ people: number; taps: Record<string, number> } | null>(null);
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  const load = useCallback(() => {
    getStillOverview()
      .then((d) => {
        setData(d);
        setEdit(Object.fromEntries(NUMBERS.map(([k]) => [k, String(d.config[k] ?? '')])));
        onLoadedRef.current?.(d);
      })
      .catch(() => setData(null));
    getMusicOverview()
      .then(setMusic)
      .catch(() => setMusic(null));
  }, []);
  useFocusEffect(load);

  const save = async (patch: Record<string, number | boolean>) => {
    setSaving(true);
    try {
      await setStillConfig(patch);
      load();
    } catch (e) {
      Alert.alert('Not saved', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };
  const changed = data ? NUMBERS.filter(([k]) => edit[k] !== String(data.config[k] ?? '')) : [];
  const soundName = (k: string) => SOUNDS.find((x) => x.id === k)?.label ?? k;

  const rows: [string, string][] = data
    ? [
        ['This week', `${data.people7d} people · ${data.started7d} started · ${data.counted7d} counted · ${data.minutes7d.toLocaleString()} min`],
        ['Last 30 days / ever', `${data.people30d} / ${data.tried} people`],
        ['Played to the end / ended early, this week', `${data.playedOut7d} / ${data.ended7d}`],
        ['Played on with the phone locked, this week', String(data.locked7d)],
        ['Bones paid this week', data.bones7d.toLocaleString()],
        ['Voice, this week', picks(data.voice, (k) => VOICE[k] ?? k)],
        ['Sound, this week', picks(data.sound, soundName)],
        ['Sleep timer, this week', picks(data.timer, (k) => (k === '0' ? 'With the voice' : `${k} min`))],
      ]
    : [];
  const places = data ? Object.entries(data.places).sort((a, b) => b[1] - a[1]) : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Be still</Text>
      <Text style={styles.footNote}>
        Wind down (5-10 min) and sleep (20-40 min, or just a sound on a timer): the words on screen, the phone's voice on 1.4.0, a sound under it. No Move points: calm minutes, the
        day's first calm session (shared with Breathe) pays Bones, and the Hound streak.
      </Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.loadError}>Run 0472_be_still.sql to see these numbers.</Text>
      ) : (
        <>
          <View style={[styles.row, { flexDirection: 'row', alignItems: 'center' }]}>
            <Text style={[styles.value, { flex: 1 }]}>Be still is open</Text>
            <Switch
              value={data.config.enabled === true}
              disabled={saving}
              onValueChange={(v) => save({ enabled: v })}
              trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
            />
          </View>
          {rows.map(([label, value]) => (
            <View key={label} style={styles.row}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.value}>{value}</Text>
            </View>
          ))}
          <View style={styles.row}>
            <Text style={styles.label}>Most played, last 30 days</Text>
            {data.sessions.length === 0 ? (
              <Text style={styles.value}>Nothing yet</Text>
            ) : (
              data.sessions.map((x) => (
                <Text key={x.session} style={styles.line}>
                  {sessionName(x.session)}: {x.n} · {x.people} people{x.avgMin != null ? ` · ${x.avgMin} min` : ''}
                </Text>
              ))
            )}
          </View>
          {music && (
            <View style={styles.row}>
              <Text style={styles.label}>Your music buttons, last 30 days ({music.people} people)</Text>
              {(['stretch', 'breathe', 'still'] as const).map((p) => (
                <Text key={p} style={styles.line}>
                  {p === 'stretch' ? 'Just stretch' : p === 'breathe' ? 'Breathe' : 'Be still'}: Spotify {music.taps[`${p}_spotify`] ?? 0} · Apple Music{' '}
                  {music.taps[`${p}_apple`] ?? 0}
                </Text>
              ))}
            </View>
          )}
          <View style={styles.row}>
            <Text style={styles.label}>Where they start, last 30 days</Text>
            {places.length === 0 ? (
              <Text style={styles.value}>Nothing yet</Text>
            ) : (
              places.map(([p, n]) => (
                <Text key={p} style={styles.line}>
                  {PLACE[p] ?? p}: {n}
                </Text>
              ))
            )}
          </View>
          <View style={[styles.row, { gap: 8 }]}>
            <Text style={styles.label}>The numbers (the day's Bones are Breathe's)</Text>
            {NUMBERS.map(([k, label]) => (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.line, { flex: 1 }]}>{label}</Text>
                <TextInput
                  value={edit[k] ?? ''}
                  onChangeText={(v) => setEdit((e) => ({ ...e, [k]: v }))}
                  keyboardType="number-pad"
                  style={styles.input}
                  accessibilityLabel={label}
                />
              </View>
            ))}
            <Pressable
              onPress={() => save(Object.fromEntries(changed.map(([k]) => [k, Number(edit[k])])))}
              disabled={saving || changed.length === 0}
              style={[styles.save, (saving || changed.length === 0) && { opacity: 0.4 }]}
              accessibilityRole="button"
            >
              <Text style={styles.saveText}>{saving ? 'Saving…' : 'Save'}</Text>
            </Pressable>
          </View>
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    row: { gap: 4, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    line: { fontSize: 13.5, color: colors.text },
    input: {
      width: 80,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.15),
      paddingHorizontal: 10,
      paddingVertical: 7,
      color: colors.text,
      fontSize: 15,
    },
    save: { alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.accent },
    saveText: { color: '#fff', fontFamily: font.headingSemibold },
  });
}
