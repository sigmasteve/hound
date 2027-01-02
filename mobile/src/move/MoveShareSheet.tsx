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
import { SegmentedControl } from '../components/SegmentedControl';
import type { Recording } from '../record/recordApi';
import { getMovingTimes, recordingSeconds } from '../record/movingTimes';
import { useDistanceUnit } from '../units/distance';
import { buildWorkCard, type WorkPart } from './todaysWork';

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
  recordings = [],
  workItems = [],
  resting,
  onClose,
}: {
  total: number;
  parts: { label: string; pts: number; color: string }[];
  workouts: MoveShareWorkout[];
  // Today's work (TW B): today's recordings and the rest of Move's list.
  recordings?: Recording[];
  workItems?: WorkPart[];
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
  const u = useDistanceUnit();
  const [moving, setMoving] = useState<Record<string, number>>({});
  // A watch's walks and runs: their miles from Health (Move's list has none).
  const [healthMi, setHealthMi] = useState<Record<string, number>>({});
  useEffect(() => {
    let cancelled = false;
    getMovingTimes().then((m) => !cancelled && setMoving(m));
    if (workItems.some((w) => w.kind !== 'other'))
      health
        .getRecentWorkouts(30)
        .then((ws) => {
          if (cancelled) return;
          const o: Record<string, number> = {};
          for (const w of ws) if (w.distanceMi != null && w.distanceMi > 0) o[w.id] = w.distanceMi;
          setHealthMi(o);
        })
        .catch(() => {});
    return () => {
      cancelled = true;
    };
    // Once an open.
  }, []);
  const work = useMemo(() => {
    const ps: WorkPart[] = [
      ...recordings.map((r) => ({
        id: r.id,
        kind: r.kind,
        name: r.kind,
        startedAt: r.startedAt,
        seconds: recordingSeconds(r, moving),
        distanceMi: r.distanceMi,
        pts: r.kind === 'ride' ? r.pts : 0,
        recorded: true,
      })),
      ...workItems.map((w) => (w.distanceMi == null && healthMi[w.id] != null ? { ...w, distanceMi: healthMi[w.id] } : w)),
    ];
    return buildWorkCard(ps, u, dayLabel(day));
  }, [recordings, workItems, moving, healthMi, u, day]);
  // Today's work first on a day with a run, or two or more parts (Steve's
  // session: 5K, walk, 5K, walk, 5K, cooldown); Move points one tap away.
  const workFirst = !!work && (work.rows.some((r) => r.kind === 'run') || work.rows.length >= 2);
  const [tab, setTab] = useState<'work' | 'move'>(workFirst ? 'work' : 'move');

  const content = useMemo(
    () =>
      buildMoveCard({
        day: dayLabel(day),
        total,
        parts,
        workouts,
        resting: withResting && resting != null ? resting : null,
        breathless: withBreathless && breathless != null ? breathless : null,
      }),
    [day, total, parts, workouts, resting, breathless, withResting, withBreathless],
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

  const showWork = tab === 'work' && !!work;
  const top = work ? (
    <SegmentedControl
      options={[
        { value: 'work', label: "Today's work" },
        { value: 'move', label: 'Move points' },
      ]}
      value={tab}
      onChange={setTab}
    />
  ) : undefined;

  return (
    <ShareSheet
      content={showWork ? { kind: 'work', card: work!, line: work!.line } : content}
      onClose={onClose}
      top={top}
      extra={showWork ? undefined : extra}
      onShared={(picture) =>
        noteMoveShare({
          action: 'share',
          picture,
          resting: !showWork && content.resting != null,
          breathless: !showWork && content.breathless != null,
          canResting: resting != null,
          canBreathless: breathless != null,
          workouts: showWork ? work!.rows.length : workouts.length,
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
