import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getFastingStreakOverview, type FastingStreakOverview } from '../fasting/fastingApi';

// Admin → Overview → Fitness → Fasting streaks (0415): who's on a streak, the
// milestones reached and what they paid, what the multiplier added, and how
// people find it (the ladder, Today's pill, the night-before nudge, the
// milestone moment). The amounts are on Bones → Fasting.
export function fastingStreakSummary(d: FastingStreakOverview): string {
  return `${d.onStreak} on a streak · ${d.milestones30d} milestones in 30 days`;
}

export function FastingStreakAdminCard({ onLoaded }: { onLoaded?: (d: FastingStreakOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<FastingStreakOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  useFocusEffect(
    useCallback(() => {
      getFastingStreakOverview()
        .then((d) => {
          setData(d);
          setError(null);
          loaded.current?.(d);
        })
        .catch((e) =>
          setError(
            e instanceof Error && /admin_fasting_streak_overview/.test(e.message)
              ? 'Run 0415_fasting_streak_ladder.sql to see these numbers.'
              : e instanceof Error
                ? e.message
                : 'Could not load the streak numbers.',
          ),
        );
    }, []),
  );

  const rows: [string, string][] = data
    ? [
        ['On a streak now (2+ days)', `${data.onStreak}`],
        ['7+ days (×1.5) / 30+ days (×2)', `${data.streak7} / ${data.streak30} · best ever ${data.bestStreak}`],
        ['Milestones reached, 30 days', `${data.milestones30d} by ${data.milestonePeople30d} ${data.milestonePeople30d === 1 ? 'person' : 'people'}`],
        ['By milestone, 30 days', data.byStep.length ? data.byStep.map((s) => `${s.day}d · ${s.reached}`).join('   ') : '—'],
        ['Milestone Bones, 30 days', data.milestoneBones30d.toLocaleString()],
        ['Multiplier’s extra Bones, 7 days', `${data.multBones7d.toLocaleString()} on ${data.multFasts7d} ${data.multFasts7d === 1 ? 'fast' : 'fasts'}`],
        ['Milestone moments seen / shared, 30 days', `${data.momentsSeen30d} / ${data.momentsShared30d}`],
        ['Opened the whole ladder, 30 days', `${data.ladderOpens30d} times by ${data.ladderPeople30d}`],
        ['Tapped the streak pill on Today, 30 days', `${data.pillTaps30d}`],
        ['Night-before nudges set / opened, 30 days', `${data.nudgesSet30d} / ${data.nudgesOpened30d}`],
      ]
    : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Fasting streaks</Text>
      <Text style={styles.footNote}>
        The ladder on Fasting (under the clock), the streak pill on Today, the nudge the evening a fast would reach a milestone, and the moment when
        one does. Stops at 3, 7, 14, 21, 30, 50, 75, 100 and every 30 after; the streak multiplies the day’s fast Bones. Amounts on Bones → Fasting.
        Test accounts left out.
      </Text>
      {error ? (
        <Text style={styles.loadError}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
          </View>
        ))
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    row: { gap: 2, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    label: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    value: { fontFamily: font.heading, fontSize: 15, color: colors.text },
  });
}
