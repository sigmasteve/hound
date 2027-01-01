import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { ShareSheet } from '../share/ShareSheet';
import { useHealthProvider } from '../health/HealthContext';
import { useBreathless } from '../breathless/useBreathless';
import { buildMoveCard, dayLabel, noteMoveShare } from './moveShare';
import type { MoveShareWorkout } from '../share/ShareCard';

// The share sheet for today on Move (MV2): the usual sheet, opening on Stats,
// with "Add to the card": resting heart rate and breathless minutes, both off
// every time it opens (Steve, Jan 2027: the right card depends on who's
// watching, and heart rate is personal). A switch shows only when there's a
// number: resting heart rate needs Health's readings, breathless minutes needs
// turning on in Goals (0315) and today's heart rate.
export function MoveShareSheet({
  total,
  parts,
  workouts,
  strength,
  resting,
  onClose,
}: {
  total: number;
  parts: { label: string; pts: number; color: string }[];
  workouts: MoveShareWorkout[];
  strength: { done: number; target: number } | null;
  resting: number | null;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const { prefs, today } = useBreathless(health);
  const breathless = prefs?.enabled && today?.hasHeartRate ? today.minutes : null;
  const [withResting, setWithResting] = useState(false);
  const [withBreathless, setWithBreathless] = useState(false);
  const day = useRef(new Date()).current;

  const content = useMemo(
    () =>
      buildMoveCard({
        day: dayLabel(day),
        total,
        parts,
        workouts,
        strength,
        resting: withResting && resting != null ? resting : null,
        breathless: withBreathless && breathless != null ? breathless : null,
      }),
    [day, total, parts, workouts, strength, resting, breathless, withResting, withBreathless],
  );

  useEffect(() => {
    noteMoveShare({ action: 'open', picture: null, resting: false, breathless: false, canResting: resting != null, canBreathless: false, workouts: workouts.length });
    // Once an open.
  }, []);

  const rows: { key: string; label: string; value: string; on: boolean; set: (v: boolean) => void }[] = [];
  if (resting != null) rows.push({ key: 'resting', label: 'Resting heart rate', value: `${resting} bpm`, on: withResting, set: setWithResting });
  if (breathless != null) rows.push({ key: 'breathless', label: 'Breathless minutes', value: `${breathless} min today`, on: withBreathless, set: setWithBreathless });

  const extra =
    rows.length > 0 ? (
      <View style={styles.extra}>
        <Text style={styles.head}>ADD TO THE CARD</Text>
        {rows.map((r) => (
          <View key={r.key} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{r.label}</Text>
              <Text style={styles.value}>{r.value}</Text>
            </View>
            <Switch
              value={r.on}
              onValueChange={r.set}
              trackColor={{ false: withAlpha(colors.text, 0.3), true: colors.green }}
              ios_backgroundColor={withAlpha(colors.text, 0.3)}
              accessibilityLabel={`Add ${r.label.toLowerCase()} to the card`}
            />
          </View>
        ))}
      </View>
    ) : undefined;

  return (
    <ShareSheet
      content={content}
      onClose={onClose}
      extra={extra}
      onShared={(picture) =>
        noteMoveShare({
          action: 'share',
          picture,
          resting: content.resting != null,
          breathless: content.breathless != null,
          canResting: resting != null,
          canBreathless: breathless != null,
          workouts: workouts.length,
        })
      }
    />
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    extra: { alignSelf: 'stretch', gap: 2 },
    head: { fontFamily: font.headingSemibold, fontSize: 11, letterSpacing: 1, color: withAlpha(colors.text, 0.55) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    label: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    value: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
  });
}
