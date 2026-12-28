import React, { useCallback, useMemo, useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getPactAdmin, setPactAdmin, shortDate, type PactAdmin } from './pactApi';

// Pacts (0519) inside Admin → Overview → Status → Hound streak: each pact's
// badges earned alone and with a pair, the asks during it, the push the day
// before, and a switch for the pact and its push. Nothing before 0519.

export function PactsAdminSection() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [list, setList] = useState<PactAdmin[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    getPactAdmin().then(setList, () => setList(null));
  }, []);
  useFocusEffect(load);

  if (!list || list.length === 0) return null;
  const flip = async (id: string, p: { enabled?: boolean; push?: boolean }) => {
    setBusy(true);
    try {
      await setPactAdmin(id, p);
      load();
    } catch (e) {
      Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };
  const sw = (label: string, value: boolean, onChange: (v: boolean) => void) => (
    <View style={styles.row}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      <Switch
        value={value}
        disabled={busy}
        onValueChange={onChange}
        trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.accent }}
        ios_backgroundColor={withAlpha(colors.text, 0.3)}
      />
    </View>
  );

  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.h}>Pacts</Text>
      {list.map((k) => (
        <View key={k.id} style={styles.card}>
          <Text style={styles.label}>
            {k.name} · {shortDate(k.startsOn)} to {shortDate(k.endsOn)}
          </Text>
          {k.stops.map((s) => (
            <Text key={s.id} style={styles.sub}>
              {s.name}: {(s.solo + s.pair).toLocaleString()} earned ({s.solo.toLocaleString()} on their own, {s.pair.toLocaleString()} with a
              pair)
            </Text>
          ))}
          <Text style={styles.sub}>
            {k.asked.toLocaleString()} pair asks during it, {k.accepted.toLocaleString()} said yes
            {k.pushOn ? ` · push ${shortDate(k.pushOn)}: ${k.pushed.toLocaleString()} sent, ${k.opened.toLocaleString()} opened` : ''}
          </Text>
          {sw('The pact is on', k.enabled, (v) => flip(k.id, { enabled: v }))}
          {sw('The push the day before', k.pushEnabled, (v) => flip(k.id, { push: v }))}
        </View>
      ))}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    h: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text, marginTop: 6 },
    card: { borderRadius: 12, padding: 10, gap: 4, backgroundColor: withAlpha(colors.text, 0.05) },
    label: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    sub: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.62) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  });
}
