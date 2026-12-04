import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { HeartbeatIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';

// Breathless minutes in Your day (0315; Steve picked version B of
// claude.ai/artifact/XGCRUATvoAsk5hiAYNgFq6): a bar under the rings, like
// water, a segment a minute up to the goal. Opens the Breathless screen.

export const BREATHLESS_ORANGE = '#e5662f';

export function BreathlessRow({ minutes, goal, noHeartRate, onOpen }: { minutes: number | null; goal: number; noHeartRate?: boolean; onOpen: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const segs = Math.min(goal, 12);
  const per = goal / segs;
  const m = minutes ?? 0;
  const done = m >= goal;
  return (
    <Pressable
      onPress={onOpen}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={`Breathless minutes: ${m} of ${goal} today. Open`}
    >
      <View style={styles.head}>
        <HeartbeatIcon size={17} color={BREATHLESS_ORANGE} weight="bold" />
        <Text style={styles.label}>Breathless minutes</Text>
        <Text style={styles.value}>
          {noHeartRate && minutes === null ? (
            <Text style={styles.dim}>No heart rate yet</Text>
          ) : done ? (
            <>
              <Text style={styles.bold}>{m}</Text>
              <Text style={styles.dim}> · goal hit</Text>
            </>
          ) : (
            <>
              <Text style={styles.bold}>{m}</Text>
              <Text style={styles.dim}> of {goal}</Text>
            </>
          )}
        </Text>
      </View>
      <View style={styles.bar}>
        {Array.from({ length: segs }, (_, i) => (
          <View
            key={i}
            style={[styles.seg, { backgroundColor: m >= (i + 1) * per ? (done ? colors.green : BREATHLESS_ORANGE) : withAlpha(BREATHLESS_ORANGE, 0.18) }]}
          />
        ))}
      </View>
    </Pressable>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { gap: 6, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    label: { flex: 1, fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    value: { fontSize: 13.5, color: colors.text },
    bold: { fontFamily: font.headingSemibold, color: colors.text },
    dim: { color: withAlpha(colors.text, 0.6) },
    bar: { flexDirection: 'row', gap: 3 },
    seg: { flex: 1, height: 7, borderRadius: 3 },
  });
}
