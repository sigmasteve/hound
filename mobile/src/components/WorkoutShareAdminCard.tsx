import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { getWorkoutShareOverview, type WorkoutShareOverview } from '../workoutShare/workoutShareApi';
import { METRICS } from '../workoutShare/metrics';

// The one line on the fold: "9 shared this week".
export function workoutShareSummary(d: WorkoutShareOverview): string {
  return d.people_7d > 0 ? `${d.people_7d} shared a walk or run this week` : `${d.tried} have tried it`;
}

const list = (o: Record<string, number> | null | undefined, names: Record<string, string>) =>
  Object.entries(o ?? {})
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${names[k] ?? k} ${n}`)
    .join(' · ') || '–';

// Admin → Overview → Fitness → Workout share card (0504): who shared a Hound
// recording on the new card, and how (picture, size, sky, the numbers on it).
export function WorkoutShareAdminCard({ onLoaded }: { onLoaded?: (d: WorkoutShareOverview) => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [data, setData] = useState<WorkoutShareOverview | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      getWorkoutShareOverview()
        .then((d) => {
          setData(d);
          onLoaded?.(d);
        })
        .catch(() => setData(null));
    }, [onLoaded]),
  );

  const metricName = Object.fromEntries(METRICS.map((m) => [m.key, m.name]));
  const rows: [string, string][] = data
    ? [
        ['Tried it, ever', `${data.tried}`],
        ['Shared, last 7 days', `${data.people_7d} people · ${data.shares_7d} shares · ${data.copies_7d} stickers copied`],
        [
          'Videos (iPhone 1.4.1), last 7 days',
          data.videos_7d == null
            ? 'Run 0518_workout_share_video.sql to see these.'
            : `${data.video_people_7d ?? 0} people · ${data.videos_7d} shared · ${data.video_failed_7d ?? 0} failed · ${data.video_make_s != null ? `${data.video_make_s} s to make` : '–'} · ${data.video_tried ?? 0} ever`,
        ],
        ['Picture, last 7 days', list(data.pictures, { stats: 'Stats', numbers: 'Number sticker', track: 'Track', route: 'Route', photo: 'Photo', sticker: 'Sticker', video: 'Video' })],
        ['Size', list(data.sizes, { story: 'Story', post: 'Post', square: 'Square' })],
        ['Sky', `${list(data.skies, { auto: 'Auto', dawn: 'Dawn', day: 'Day', night: 'Night' })} · picked their own ${data.sky_changed_7d} · rain or snow ${data.weather_7d}`],
        ['Numbers on the card', (data.metrics ?? []).map((m) => `${metricName[m.metric] ?? m.metric} ${m.count}`).join(' · ') || '–'],
      ]
    : [];

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <Text style={text.h4}>Workout share card</Text>
      <Text style={styles.footNote}>Sharing a walk, run, hike or ride recorded in Hound: the 3D track, the route, a photo, a sticker or the video.</Text>
      {data === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : data === null ? (
        <Text style={styles.loadError}>Run 0504_workout_share.sql to see these numbers.</Text>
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
