import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getWalksPromptOverview, type WalksPromptOverview } from '../admin/adminApi';

const TAP: Record<string, string> = {
  'card:watch': 'I start a workout',
  'card:phone': 'I just walk',
  'card:ask_again': 'Ask Apple again',
  'card:found': 'Walks found on looking again',
  'card:still_none': 'Still none on looking again',
  'card:hide': 'Hid the card',
  'sheet:open_health': 'Open Health',
  'sheet:record': 'Record a walk',
  'health_data:watch': 'Health data: watch fix',
  'health_data:phone': 'Health data: phone fix',
};

// Inside Health syncs (0531, NW5): the "Walks not reaching Hound" card on
// miles challenges that count workouts. Who needs it now, who saw it, who got
// walks after, and what they tapped. Nothing on a server without 0531.
export function WalksAdminSection() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [d, setD] = useState<WalksPromptOverview | null>(null);

  const load = useCallback(() => {
    getWalksPromptOverview(30)
      .then(setD)
      .catch(() => {});
  }, []);
  useFocusEffect(load);

  if (!d) return null;
  const taps = d.taps.filter((t) => TAP[t.what]);
  return (
    <>
      <Text style={styles.head}>Walks not reaching Hound</Text>
      <Text style={styles.note}>
        {d.needNow === 0
          ? 'Nobody in a workout-miles challenge is missing walks right now.'
          : `${d.needNow} in a workout-miles challenge with steps but no walks in 30 days: ${d.need.map((p) => p.name).join(', ')}${d.needNow > d.need.length ? ` +${d.needNow - d.need.length}` : ''}`}
      </Text>
      <Text style={styles.note}>
        Last {d.days} days: {d.seen} saw the card · {d.fixed} got walks after
      </Text>
      {taps.length > 0 && (
        <Text style={styles.note}>{taps.map((t) => `${TAP[t.what]} ${t.times} (${t.people})`).join(' · ')}</Text>
      )}
    </>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    note: { fontSize: 12.5, lineHeight: 18, color: withAlpha(colors.text, 0.65) },
    head: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text, marginTop: 4 },
  });
}
