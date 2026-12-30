import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getMilesOverview, milesText, type MilesOverview } from '../challenges/handMilesApi';

// Admin → Overview → Games → Miles challenges (0304): miles challenges
// running, how many give each person a goal and how many take miles by
// hand; this week's hand miles (who, how many, walk / jog / run, catching
// up on earlier days, changes); and of the people in per-person challenges
// that have ended, how many reached the goal.
export function MilesAdminCard({ onChanged }: { onChanged?: (o: MilesOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<MilesOverview | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getMilesOverview()
        .then((d) => {
          setData(d);
          if (d) onChanged?.(d);
        })
        .catch(() => setData(null));
    }, [onChanged]),
  );

  const stat = (label: string, value: string) => (
    <View style={styles.stat}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Miles challenges</Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.note}>Run 0304_miles_each_and_by_hand.sql to see these numbers.</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {stat('miles challenges running', String(data.milesLive))}
            {stat('a goal each (ever)', `${data.perPersonLive} (${data.perPersonEver})`)}
            {stat('hand miles on (ever)', `${data.handOnLive} (${data.handOnEver})`)}
          </View>
          <View style={styles.grid}>
            {stat('added by hand this week', `${data.handPeople7d} (${data.handPeopleEver} ever)`)}
            {stat('entries this week', String(data.handEntries7d))}
            {stat('miles by hand this week', milesText(data.handMiles7d))}
          </View>
          <Text style={styles.note}>
            This week by hand: walk {milesText(data.handByActivity7d.walk)} · jog {milesText(data.handByActivity7d.jog)} · run{' '}
            {milesText(data.handByActivity7d.run)} mi. {data.backfilled7d} entries caught up an earlier day, {data.edited7d} were changed.
          </Text>
          <View style={styles.grid}>
            {stat('workouts: on foot · rides too · rides only', `${data.onFootLive} · ${data.ridesLive} · ${data.ridesOnlyLive}`)}
            {stat('left out a workout (ever)', String(data.skipPeopleEver))}
            {stat('left out this week', String(data.skips7d))}
          </View>
          <Text style={styles.note}>
            Running challenges that count logged workouts, by what counts. {data.switchedEver} had it changed after they were made.
          </Text>
          <Text style={styles.note}>
            {data.inEnded > 0
              ? `Per-person challenges that ended: ${data.reachedEnded} of ${data.inEnded} people reached their goal.`
              : 'No per-person challenge has ended yet.'}
          </Text>
        </>
      )}
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    grid: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, padding: 10, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    value: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    label: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.65) },
  });
}
