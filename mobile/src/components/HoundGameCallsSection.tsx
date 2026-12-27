import React, { useCallback, useMemo, useState } from 'react';
import { Alert, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getHoundGameCalls, setHoundGameCalls, type HoundGameCalls } from '../admin/houndGameApi';

// Admin → Overview → Hound Game → Game invites (0510): a player calls a friend
// into Hound Legends and Hound sends the push ("Steve wants to play capture
// the flag"). The switch (off to start; admins and test accounts can still
// call each other), the limits, and the last 7 days.

type Draft = { friendGapMin: string; sentDay: string; receivedDay: string; quietFrom: string; quietTo: string };

const MISS: [string, string][] = [
  ['their_limit', 'their day full'],
  ['sent_limit', 'sender’s day full'],
  ['friend_wait', 'same friend too soon'],
  ['quiet', 'quiet hours'],
  ['cant', 'can’t be called'],
  ['off', 'switched off'],
];

const hour = (h: number) => (h === 0 || h === 24 ? '12 AM' : h === 12 ? '12 PM' : h < 12 ? `${h} AM` : `${h - 12} PM`);
const pct = (a: number, b: number) => (b > 0 ? ` · ${Math.round((a / b) * 100)}%` : '');

export function HoundGameCallsSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [c, setC] = useState<HoundGameCalls | null | undefined>(undefined);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const take = useCallback((d: HoundGameCalls | null) => {
    setC(d);
    if (d) {
      setDraft({
        friendGapMin: String(d.config.friendGapMin / 60),
        sentDay: String(d.config.sentDay),
        receivedDay: String(d.config.receivedDay),
        quietFrom: String(d.config.quietFrom),
        quietTo: String(d.config.quietTo),
      });
    }
  }, []);
  const load = useCallback(() => {
    getHoundGameCalls()
      .then(take)
      .catch(() => setC(null));
  }, [take]);
  useFocusEffect(load);

  if (c === undefined) return null;
  if (!c || !draft) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Game invites</Text>
        <Text style={styles.note}>Not on this server yet (run 0510).</Text>
      </Card>
    );
  }

  const save = async (patch: Parameters<typeof setHoundGameCalls>[0]) => {
    setSaving(true);
    try {
      take(await setHoundGameCalls(patch));
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };
  const num = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? undefined : Number(s));
  const saveNumbers = () => {
    const gap = num(draft.friendGapMin);
    void save({
      friendGapMin: gap === undefined ? undefined : Math.round(gap * 60),
      sentDay: num(draft.sentDay),
      receivedDay: num(draft.receivedDay),
      quietFrom: num(draft.quietFrom),
      quietTo: num(draft.quietTo),
    });
  };
  const changed =
    draft.friendGapMin !== String(c.config.friendGapMin / 60) ||
    draft.sentDay !== String(c.config.sentDay) ||
    draft.receivedDay !== String(c.config.receivedDay) ||
    draft.quietFrom !== String(c.config.quietFrom) ||
    draft.quietTo !== String(c.config.quietTo);

  const field = (key: keyof Draft, label: string, unit?: string) => (
    <View style={styles.row}>
      <Text style={[styles.statK, { flex: 1 }]}>{label}</Text>
      <TextInput
        value={draft[key]}
        onChangeText={(t) => setDraft((d) => (d ? { ...d, [key]: t } : d))}
        keyboardType="numeric"
        style={styles.input}
        accessibilityLabel={label}
      />
      {unit ? <Text style={styles.note}>{unit}</Text> : null}
    </View>
  );

  const stats: [string, string][] = [
    ['Calls sent', c.sent.toLocaleString()],
    ['Tapped', `${c.tapped.toLocaleString()}${pct(c.tapped, c.sent)}`],
    ['Opened the game / download / page', `${c.opened.game} / ${c.opened.download} / ${c.opened.site}`],
    ['Capture the flag · Raid · Play', `${c.games.flag} · ${c.games.crates} · ${c.games.play}`],
    ['People who called · were called', `${c.callers} · ${c.called}`],
    ['Players with game invites off', `${c.switchedOff} of ${c.players}`],
  ];
  const misses = MISS.filter(([k]) => (c.misses[k] ?? 0) > 0);

  return (
    <Card style={{ gap: 8 }} elevated={false}>
      <Text style={text.h4}>Game invites</Text>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>Friends can call friends into the game</Text>
        <Switch
          value={c.config.enabled}
          disabled={saving}
          onValueChange={(v) => void save({ enabled: v })}
          trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
          accessibilityLabel="Friends can call friends into the game"
        />
      </View>
      {!c.config.enabled && (
        <Text style={styles.note}>Off: only admins and test accounts can call each other, to try it.</Text>
      )}
      {field('friendGapMin', 'Same friend again after', 'hours')}
      {field('sentDay', 'Sent a day, a person')}
      {field('receivedDay', 'Received a day, a person')}
      {field('quietTo', 'Calls arrive from (their clock, 0-23)', hour(Number(draft.quietTo) || 0))}
      {field('quietFrom', 'Until (1-24)', hour(Number(draft.quietFrom) || 0))}
      <View style={{ flexDirection: 'row' }}>
        <Button label={saving ? 'Saving…' : 'Save'} small disabled={saving || !changed} onPress={saveNumbers} />
      </View>
      <View style={styles.divider} />
      <Text style={styles.head}>Last 7 days</Text>
      {stats.map(([k, v]) => (
        <View key={k} style={styles.row}>
          <Text style={[styles.statK, { flex: 1 }]}>{k}</Text>
          <Text style={styles.statV}>{v}</Text>
        </View>
      ))}
      {misses.length > 0 && (
        <Text style={styles.note}>
          {'Didn’t go: ' + misses.map(([k, label]) => `${c.misses[k]} ${label}`).join(' · ')}
        </Text>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    head: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    statK: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    statV: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: withAlpha(colors.text, 0.15) },
    input: {
      width: 52,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.2),
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 4,
      color: colors.text,
      textAlign: 'center',
    },
  });
}
