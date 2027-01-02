import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BarbellIcon, PersonSimpleWalkIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getActiveRecording, movingMs, onRecording, type ActiveRecording } from './recorder';
import { clock, metersToMiles } from './track';
import { fmtDist } from '../units/distance';

// The top of Move (0317): start a walk, run, hike or ride, or count reps;
// while a recording is going, the strip to get back to it.

const DOING = { walk: 'walk', run: 'run', hike: 'hike', ride: 'ride' } as const;

// liveOnly (Move, Jan 2027): only the recording that's going; Record and
// Count reps are in Move's bottom bar.
export function RecordReps({ onRecord, onReps, liveOnly = false }: { onRecord: () => void; onReps: () => void; liveOnly?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [active, setActive] = useState<ActiveRecording | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    getActiveRecording().then(setActive);
    const off = onRecording(setActive);
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => {
      off();
      clearInterval(t);
    };
  }, []);

  if (active) {
    return (
      <Pressable onPress={onRecord} style={styles.live} accessibilityRole="button" accessibilityLabel={`Your ${DOING[active.kind]} is recording. Open it`}>
        <View style={[styles.dot, { backgroundColor: active.pausedAt != null ? colors.amber : '#d6453d' }]} />
        <View style={{ flex: 1 }}>
          <Text style={styles.liveTitle}>
            Your {DOING[active.kind]} is {active.pausedAt != null ? 'paused' : 'recording'}
          </Text>
          <Text style={styles.liveSub}>
            {clock(movingMs(active))} · {fmtDist(metersToMiles(active.track.distanceM), { digits: 2 })}
          </Text>
        </View>
        <Text style={styles.liveGo}>Open ›</Text>
      </Pressable>
    );
  }
  if (liveOnly) return null;

  return (
    <View style={styles.row}>
      <Pressable onPress={onRecord} style={styles.tile} accessibilityRole="button">
        <PersonSimpleWalkIcon size={24} color={colors.accentActive} weight="bold" />
        <Text style={styles.title}>Record an activity</Text>
        <Text style={styles.sub}>Walk, run, hike or ride</Text>
      </Pressable>
      <Pressable onPress={onReps} style={styles.tile} accessibilityRole="button">
        <BarbellIcon size={24} color={colors.accentActive} weight="bold" />
        <Text style={styles.title}>Count reps</Text>
        <Text style={styles.sub}>Camera or the phone’s motion</Text>
      </Pressable>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', gap: 10 },
    tile: { flex: 1, minHeight: 88, borderRadius: 16, padding: 12, gap: 3, backgroundColor: colors.surface },
    title: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    sub: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    live: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, borderRadius: 16, padding: 12, backgroundColor: withAlpha(colors.accent, 0.14) },
    dot: { width: 10, height: 10, borderRadius: 5 },
    liveTitle: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    liveSub: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    liveGo: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.accentActive },
  });
}
