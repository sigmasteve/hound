import React, { useCallback, useMemo, useState } from 'react';
import { Alert, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getHoundGamePushes, setHoundGamePushes, type HoundGamePushes } from '../admin/houndGameApi';

// Admin → Overview → Hound Game → Game notifications (0513): Hound Legends'
// own pushes, to the game's phones only. Calls go there instead of Hound when
// the friend has the game's notifications on (Game invites above has the call
// switch and limits); gifts at your doghouse and Old Thunder's visits each
// have a switch here, on to start. Phones by kind and the last 7 days.

type Draft = { fromHour: string; toHour: string; playingMin: string };

const hour = (h: number) => (h === 0 || h === 24 ? '12 AM' : h === 12 ? '12 PM' : h < 12 ? `${h} AM` : `${h - 12} PM`);
const pct = (a: number, b: number) => (b > 0 ? ` · ${Math.round((a / b) * 100)}%` : '');

export function HoundGamePushesSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [c, setC] = useState<HoundGamePushes | null | undefined>(undefined);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const take = useCallback((d: HoundGamePushes | null) => {
    setC(d);
    if (d) {
      setDraft({ fromHour: String(d.config.fromHour), toHour: String(d.config.toHour), playingMin: String(d.config.playingMin) });
    }
  }, []);
  const load = useCallback(() => {
    getHoundGamePushes()
      .then(take)
      .catch(() => setC(null));
  }, [take]);
  useFocusEffect(load);

  if (c === undefined) return null;
  if (!c || !draft) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Game notifications</Text>
        <Text style={styles.note}>Not on this server yet (run 0513).</Text>
      </Card>
    );
  }

  const save = async (patch: Partial<HoundGamePushes['config']>) => {
    setSaving(true);
    try {
      take(await setHoundGamePushes(patch));
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };
  const num = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? undefined : Number(s));
  const changed =
    draft.fromHour !== String(c.config.fromHour) ||
    draft.toHour !== String(c.config.toHour) ||
    draft.playingMin !== String(c.config.playingMin);

  const toggle = (label: string, line: string, value: boolean, key: 'giftsEnabled' | 'visitsEnabled') => (
    <View style={{ gap: 2 }}>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>{label}</Text>
        <Switch
          value={value}
          disabled={saving}
          onValueChange={(v) => void save({ [key]: v })}
          trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
          accessibilityLabel={label}
        />
      </View>
      <Text style={styles.note}>{line}</Text>
    </View>
  );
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

  const rows: [string, string][] = [
    [
      'Calls to the game',
      `${c.call.sent} to ${c.call.people} · tapped ${c.call.tapped}${pct(c.call.tapped, c.call.sent)} · ${c.call.toHound} went to Hound`,
    ],
    ['Gifts at the doghouse', `${c.gift.sent} to ${c.gift.people} · tapped ${c.gift.tapped}${pct(c.gift.tapped, c.gift.sent)}`],
    ['Old Thunder’s visits', `${c.boss.sent} to ${c.boss.people} · tapped ${c.boss.tapped}${pct(c.boss.tapped, c.boss.sent)}`],
  ];

  return (
    <Card style={{ gap: 8 }} elevated={false}>
      <Text style={text.h4}>Game notifications</Text>
      <Text style={styles.note}>
        {`Phones with the game’s notifications: ${c.phones.people} ${c.phones.people === 1 ? 'person' : 'people'} · iPhone ${c.phones.ios} · iPad ${c.phones.ipad} · Android ${c.phones.android}`}
      </Text>
      {toggle('Gifts at the doghouse', '“Sky left something at your doghouse”. One a day, never while they’re playing.', c.config.giftsEnabled, 'giftsEnabled')}
      {toggle('Old Thunder’s visits', '“Old Thunder is in the valley”. Once a visit, testers only while the visit is.', c.config.visitsEnabled, 'visitsEnabled')}
      <Text style={styles.note}>Calls use Game invites’ switch above, and reach the game first when the friend has it.</Text>
      {field('fromHour', 'Gifts and visits arrive from (their clock, 0-23)', hour(Number(draft.fromHour) || 0))}
      {field('toHour', 'Until (1-24)', hour(Number(draft.toHour) || 0))}
      {field('playingMin', 'Playing means opened in the last', 'min')}
      <View style={{ flexDirection: 'row' }}>
        <Button
          label={saving ? 'Saving…' : 'Save'}
          small
          disabled={saving || !changed}
          onPress={() =>
            void save({ fromHour: num(draft.fromHour), toHour: num(draft.toHour), playingMin: num(draft.playingMin) })
          }
        />
      </View>
      <View style={styles.divider} />
      <Text style={styles.head}>Last 7 days</Text>
      {rows.map(([k, v]) => (
        <View key={k} style={{ gap: 1 }}>
          <Text style={styles.statV}>{k}</Text>
          <Text style={styles.statK}>{v}</Text>
        </View>
      ))}
      <Text style={styles.note}>
        {`Switched off on their phone: calls ${c.switchedOff.calls} · gifts ${c.switchedOff.gifts} · visits ${c.switchedOff.visits}`}
      </Text>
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
