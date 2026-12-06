import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { CaretRightIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { HAS_3D } from '../health/nativeBuild';
import { isStagingApp } from '../lib/appVersion';
import { noteTodayTap } from '../home/todayExtras';
import { getFetchState, type FetchState } from './fetchApi';
import { FetchBoard, todayLine } from './FetchBoard';

// Fetch Trail on Today's Hound card (0328; Steve, Dec 2026: "I also want
// Fetch Trail to be on the Today screen on the Hound card ... and the
// leaderboard as well"): where you stand today against everyone, in one line
// and one row (Steve: it "should NOT expand much larger than this"), and a tap
// takes your hound for a run. Only where Fetch Trail is open (staging and a
// 1.3.0 build, like the Kennel's row), and read again whenever Today comes
// back into view, so a run just finished shows.

export const fetchTrailOnToday = () => HAS_3D && isStagingApp();

export function FetchTrailToday({ houndName, onOpen }: { houndName: string; onOpen: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [st, setSt] = useState<FetchState | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!fetchTrailOnToday()) return;
      let live = true;
      getFetchState()
        .then((s) => live && setSt(s))
        .catch(() => {});
      return () => {
        live = false;
      };
    }, []),
  );

  if (!fetchTrailOnToday() || !st || st.enabled === false) return null;
  return (
    <Pressable
      onPress={() => {
        noteTodayTap('fetch_trail');
        onOpen();
      }}
      style={({ pressed }) => [styles.box, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={`Fetch Trail. ${todayLine(st)}. Take ${houndName} for a run`}
    >
      <View style={styles.head}>
        <Text style={styles.title}>Fetch Trail</Text>
        <Text style={styles.go}>Run</Text>
        <CaretRightIcon size={13} color={colors.accentActive} />
      </View>
      <Text style={styles.line} numberOfLines={1}>
        {todayLine(st)}
      </Text>
      <FetchBoard st={st} compact one />
    </Pressable>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    box: { gap: 6, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    head: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    title: { flex: 1, fontSize: 14.5, fontFamily: font.heading, color: colors.text },
    go: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    line: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
  });
}
