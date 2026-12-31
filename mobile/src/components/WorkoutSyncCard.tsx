import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useAuth } from '../auth/AuthContext';
import type { HealthProvider } from '../health/types';
import { isHoundApp } from '../health/dedupeWorkouts';
import { recordWorkoutHistory } from '../workouts/supabaseWorkoutHistory';
import { getWorkoutSyncLog, onWorkoutSync, type WorkoutSyncLog } from '../workouts/workoutSyncLog';

// You → Health data: the last time the phone sent Health's workouts to
// Hound, what Health handed over by app, and the server's answer, with Sync
// workouts now (Steve, Dec 2026: a Peloton ride in Apple Health never
// reached Move, silently). Apple Health never says an app can't read
// workouts; it hands over only the app's own, so all-Hound is called out.

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export function WorkoutSyncCard({ health }: { health: HealthProvider }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { user } = useAuth();
  const [log, setLog] = useState<WorkoutSyncLog | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    getWorkoutSyncLog().then(setLog);
    return onWorkoutSync(setLog);
  }, []);

  const syncNow = useCallback(async () => {
    // Never the sample workouts of a phone with no usable Health.
    if (!user?.id || health.platform === 'mock') return;
    setBusy(true);
    setProblem(null);
    try {
      const w = await health.getRecentWorkouts(50);
      await recordWorkoutHistory(user.id, w, health);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      getWorkoutSyncLog().then(setLog);
    }
  }, [health, user?.id]);

  const askAgain = useCallback(async () => {
    if (!health.requestWorkoutAccess) return;
    setBusy(true);
    await health.requestWorkoutAccess().catch(() => false);
    setBusy(false);
    await syncNow();
  }, [health, syncNow]);

  const apps = log ? Object.entries(log.byApp).sort((a, b) => b[1] - a[1]) : [];
  const onlyHound = !!log && log.read > 0 && apps.every(([a]) => isHoundApp(a));
  const error = problem ?? log?.error ?? null;

  return (
    <Card style={styles.card} elevated={false}>
      <Text style={styles.title}>Workouts from {health.platformLabel}</Text>
      {log ? (
        <>
          <Text style={styles.line}>
            Sent {ago(log.at)}: {log.sent} of {log.read} read
          </Text>
          {apps.length > 0 && <Text style={styles.line}>{apps.map(([a, n]) => `${a} ${n}`).join(' · ')}</Text>}
          {log.newestOther && (
            <Text style={styles.line}>
              Newest from another app: {log.newestOther.name}, {log.newestOther.app}, {new Date(log.newestOther.when).toLocaleString()}
            </Text>
          )}
          {onlyHound && (
            <Text style={[styles.line, { color: colors.amber }]}>
              {health.platformLabel} is giving Hound only its own workouts, so rides and gym sessions from your other apps aren't counting.
              Tap Ask Apple Health again and allow Workouts. If nothing appears: Settings → Health → Data Access & Devices → Hound, and
              set Workouts to Full Access under reading.
            </Text>
          )}
        </>
      ) : (
        <Text style={styles.line}>Not sent from this phone yet.</Text>
      )}
      {error && <Text style={[styles.line, { color: colors.amber }]}>The server said: {error}</Text>}
      <View style={styles.buttons}>
        {onlyHound && health.requestWorkoutAccess && (
          <Button label="Ask Apple Health again" small disabled={busy || !user?.id} onPress={askAgain} />
        )}
        <Button label={busy ? 'Syncing workouts…' : 'Sync workouts now'} small variant="secondary" disabled={busy || !user?.id} onPress={syncNow} />
      </View>
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { gap: 6, alignSelf: 'stretch' },
    title: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    line: { fontSize: 13, lineHeight: 18, color: withAlpha(colors.text, 0.75) },
    buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  });
}
