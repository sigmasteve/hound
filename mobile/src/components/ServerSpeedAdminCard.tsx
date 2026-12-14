import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { fmtMs, getServerSpeed, perDay, resetServerSpeed, type ServerSpeed, type SpeedGroup } from '../admin/serverSpeedApi';

// Admin → Overview → Status → Server speed (0409; Steve, Dec 2026: "how would I
// know it's working"): each group of the app's busiest calls, the average now
// against the saved "before", how often it's called, and a check that every
// recent Move points day is still right. Reset and save as before starts a
// fresh comparison.

function ago(iso: string | null): string {
  if (!iso) return 'an unknown time';
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
}

export function ServerSpeedAdminCard({ onChanged }: { onChanged?: (s: ServerSpeed) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<ServerSpeed | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    getServerSpeed().then((d) => {
      setData(d);
      if (d) onChanged?.(d);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useFocusEffect(load);

  const reset = () =>
    Alert.alert('Reset and save as before?', 'Today’s numbers become the “before”, and the counts start again from now.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        onPress: async () => {
          setBusy(true);
          try {
            const d = await resetServerSpeed();
            setData(d);
            onChanged?.(d);
          } catch (e) {
            Alert.alert('Couldn’t reset', e instanceof Error ? e.message : 'Try again.');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  if (data === undefined)
    return (
      <Card elevated={false}>
        <ActivityIndicator color={colors.accent} />
      </Card>
    );
  if (data === null)
    return (
      <Card elevated={false}>
        <Text style={styles.note}>Run 0409_server_speed.sql to see these.</Text>
      </Card>
    );

  const before = data.before;
  const row = (g: SpeedGroup) => {
    const was = before?.groups.find((b) => b.key === g.key);
    const change = g.avgMs != null && was?.avgMs ? (g.avgMs - was.avgMs) / was.avgMs : null;
    const nowDay = perDay(g.calls, data.since);
    const wasDay = was && before ? perDay(was.calls, before.since, before.takenAt) : null;
    const good = change != null && change <= -0.1;
    const bad = change != null && change >= 0.15;
    return (
      <View key={g.key} style={styles.row}>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={styles.label}>{g.label}</Text>
          <Text style={styles.small}>
            {g.calls === 0 ? 'No calls yet' : `${g.calls.toLocaleString()} calls${nowDay != null ? ` · ${Math.round(nowDay).toLocaleString()} a day` : ''}`}
            {wasDay != null ? ` (was ${Math.round(wasDay).toLocaleString()})` : ''}
            {g.calls > 0 ? ` · longest ${fmtMs(g.maxMs)}` : ''}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 1 }}>
          <Text style={styles.value}>{g.avgMs != null ? fmtMs(g.avgMs) : '—'}</Text>
          {was?.avgMs != null && (
            <Text style={[styles.small, good && { color: colors.green }, bad && { color: colors.amber }]}>
              was {fmtMs(was.avgMs)}
              {change != null ? ` · ${change < 0 ? '↓' : '↑'} ${Math.abs(Math.round(change * 100))}%` : ''}
            </Text>
          )}
        </View>
      </View>
    );
  };

  const mc = data.moveCheck;
  return (
    <Card style={{ gap: 10 }} elevated={false}>
      <Text style={text.h4}>Server speed</Text>
      {!data.available ? (
        <Text style={styles.note}>The server’s query counts (pg_stat_statements) can’t be read here.</Text>
      ) : (
        <>
          <Text style={styles.note}>
            The average time of each kind of call, over the last {ago(data.since)}
            {before ? `, against “${before.label}”` : ''}. Green is faster.
          </Text>
          {data.groups.map(row)}
        </>
      )}
      <View style={[styles.check, { borderColor: mc.differ > 0 ? colors.amber : withAlpha(colors.green, 0.6) }]}>
        <Text style={styles.label}>
          {mc.checked === 0
            ? 'Move points check: no recent Move points days yet'
            : mc.differ === 0
              ? `Move points check: all ${mc.checked} recent days are right ✓`
              : `Move points check: ${mc.differ} of ${mc.checked} recent days differ`}
        </Text>
        <Text style={styles.small}>Each day’s saved Move points against working them out again now (the last two days).</Text>
        {mc.examples.map((x, i) => (
          <Text key={i} style={styles.small}>
            {x.name} · {x.challenge} · {x.day}: saved {x.saved.toLocaleString()}, now {x.now.toLocaleString()}
          </Text>
        ))}
      </View>
      {data.available && (
        <Pressable onPress={reset} disabled={busy} style={({ pressed }) => [styles.button, (pressed || busy) && { opacity: 0.6 }]} accessibilityRole="button">
          <Text style={styles.buttonText}>{busy ? 'Resetting…' : 'Reset and save as before'}</Text>
        </Pressable>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    label: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.text },
    value: { fontSize: 16, fontFamily: font.headingSemibold, color: colors.text },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    check: { gap: 3, padding: 10, borderRadius: 10, borderWidth: 1.5 },
    button: { alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, borderWidth: 1.5, borderColor: colors.accent },
    buttonText: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.accentActive },
  });
}
