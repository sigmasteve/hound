import React, { useCallback, useMemo, useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getHoundGameInvites, setHoundGameInvites, type HoundGameInvites } from '../admin/houndGameApi';

// Admin → Overview → Hound Game → Social → Inviting friends (0524): a
// player's invite code for Hound Legends (houndchallenge.net/play/<code>),
// who brought whom in, and how far they got (friends, then the bridge won).
// On to start.

const pct = (a: number, b: number) => (b > 0 ? ` · ${Math.round((a / b) * 100)}%` : '');

export function HoundGameInvitesSection() {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [c, setC] = useState<HoundGameInvites | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    getHoundGameInvites()
      .then(setC)
      .catch(() => setC(null));
  }, []);
  useFocusEffect(load);

  if (c === undefined) return null;
  if (!c) {
    return (
      <Card style={{ gap: 6 }} elevated={false}>
        <Text style={text.h4}>Inviting friends</Text>
        <Text style={styles.note}>Not on this server yet (run 0524).</Text>
      </Card>
    );
  }

  const toggle = async (v: boolean) => {
    setSaving(true);
    try {
      setC(await setHoundGameInvites(v));
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const tried = (k: string) => c.triesWeek[k] ?? 0;
  const stats: [string, string][] = [
    ['Players with a code', c.codes.toLocaleString()],
    ['Brought in (new to Legends)', `${c.invites.toLocaleString()} · ${c.invitesWeek} this week`],
    ['New Hound accounts among them', `${c.newAccounts}${pct(c.newAccounts, c.invites)}`],
    ['Friends now', `${c.accepted}${pct(c.accepted, c.invites)}`],
    ['Won the bridge', `${c.bridge}${pct(c.bridge, c.invites)}`],
    ['Complete (both)', `${c.complete}${pct(c.complete, c.invites)} · ${c.completeWeek} this week`],
    ['People who brought someone', c.inviters.toLocaleString()],
    ['Codes used this week', `${tried('ok')} · wrong ${tried('not_found')} · already friends ${tried('already')}`],
  ];

  return (
    <Card style={{ gap: 8 }} elevated={false}>
      <Text style={text.h4}>Inviting friends</Text>
      <View style={styles.row}>
        <Text style={[styles.statK, { flex: 1 }]}>Invite codes work</Text>
        <Switch
          value={c.config.enabled}
          disabled={saving}
          onValueChange={(v) => void toggle(v)}
          trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
          accessibilityLabel="Invite codes work"
        />
      </View>
      {!c.config.enabled && <Text style={styles.note}>Off: codes match no one and the game gets none.</Text>}
      {stats.map(([k, v]) => (
        <View key={k} style={styles.row}>
          <Text style={[styles.statK, { flex: 1 }]}>{k}</Text>
          <Text style={styles.statV}>{v}</Text>
        </View>
      ))}
      {c.missesDay > 100 && <Text style={styles.note}>{`${c.missesDay} wrong codes looked up on the website today.`}</Text>}
      {c.top.length > 0 && (
        <>
          <View style={styles.divider} />
          <Text style={styles.head}>Who brought the most</Text>
          {c.top.map((r) => (
            <View key={r.id} style={styles.row}>
              <Text style={[styles.statK, { flex: 1 }]} numberOfLines={1}>{r.name}</Text>
              <Text style={styles.statV}>{`${r.complete} of ${r.invites}`}</Text>
            </View>
          ))}
        </>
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
  });
}
