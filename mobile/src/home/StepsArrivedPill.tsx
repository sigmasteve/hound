import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { CheckIcon, SneakerMoveIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { onAppSynced, syncAllChallenges } from '../challenges/appSync';
import { getMyStepFreshness, noteStepFresh, type MyStepFreshness } from '../health/stepFreshness';
import { WEB } from '../web/webReadOnly';

// Steps you can trust (0475; Steve, Dec 2026, Sync1-4 on the design canvas):
// when Today loads and its sync brings steps in, "+3,420 steps just arrived ·
// last ones at 11:20 AM" for a few seconds, then it folds away. Nothing new,
// nothing shown. After noon with 0 today it stays, with the last real steps
// and a way to fix it; three days at 0 is HealthZeroBanner's instead. An iPad
// works like a phone (steps typed into Health post the same way); only the
// empty case is worded for it.

const IPAD = Platform.OS === 'ios' && (Platform as { isPad?: boolean }).isPad === true;
// How soon after Today comes up a sync's steps count as "just arrived".
const LOAD_WINDOW_MS = 90_000;
// A save this recent was this sync's.
const FRESH_MS = 120_000;
const SHOW_MS = 4_500;
const ZERO_FROM_HOUR = 12;
const ZERO_LAST_WITHIN_MS = 72 * 3_600_000;

type Pill =
  | { kind: 'new'; added: number; since: Date | null; total: number }
  | { kind: 'zero'; lastAt: Date; lastSteps: number }
  | null;

function clock(d: Date): string {
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function when(d: Date): string {
  const today = new Date();
  const y = new Date(today);
  y.setDate(y.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return clock(d);
  if (d.toDateString() === y.toDateString()) return `yesterday ${clock(d)}`;
  return `${d.toLocaleDateString([], { weekday: 'long' })} ${clock(d)}`;
}

export function pillFor(f: MyStepFreshness, localHour: number): Pill {
  const fresh = f.stepsAt && f.now.getTime() - f.stepsAt.getTime() < FRESH_MS;
  if (fresh && f.steps > 0) {
    if (f.prevSteps != null && f.prevAt) {
      const added = f.steps - f.prevSteps;
      return added > 0 ? { kind: 'new', added, since: f.prevAt, total: f.steps } : null;
    }
    // Today's first steps: no count before them today.
    return f.prevSteps == null ? { kind: 'new', added: f.steps, since: null, total: f.steps } : null;
  }
  if (f.steps === 0 && localHour >= ZERO_FROM_HOUR && f.lastAt && f.lastSteps && f.now.getTime() - f.lastAt.getTime() < ZERO_LAST_WITHIN_MS) {
    return { kind: 'zero', lastAt: f.lastAt, lastSteps: f.lastSteps };
  }
  return null;
}

export function StepsArrivedPill({ compact = false }: { compact?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const navigation = useNavigation<any>();
  const focused = useIsFocused();
  const [pill, setPill] = useState<Pill>(null);
  const loadedAt = useRef(Date.now());
  const shownFor = useRef<number | null>(null);
  const fade = useRef(new Animated.Value(1)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const check = useCallback(async () => {
    if (WEB) return;
    const f = await getMyStepFreshness().catch(() => null);
    if (!f) return;
    const next = pillFor(f, new Date().getHours());
    if (next?.kind === 'new') {
      // Only for the sync Today's own load ran, and once per save.
      const key = f.stepsAt?.getTime() ?? 0;
      if (Date.now() - loadedAt.current > LOAD_WINDOW_MS || shownFor.current === key) return;
      shownFor.current = key;
      noteStepFresh('pill_new');
      fade.setValue(1);
      setPill(next);
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(async () => {
        const still = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
        if (still) return setPill((p) => (p?.kind === 'new' ? null : p));
        Animated.timing(fade, { toValue: 0, duration: 450, useNativeDriver: true }).start(() =>
          setPill((p) => (p?.kind === 'new' ? null : p)),
        );
      }, SHOW_MS);
      return;
    }
    if (next?.kind === 'zero') {
      setPill((p) => {
        if (p?.kind !== 'zero') noteStepFresh('pill_zero');
        return next;
      });
      fade.setValue(1);
      return;
    }
    setPill((p) => (p?.kind === 'zero' ? null : p));
  }, [fade]);

  useEffect(() => {
    if (!focused) return;
    loadedAt.current = Date.now();
    // In case the sync was skipped (one a minute at most) or already done.
    const t = setTimeout(check, 6_000);
    const off = onAppSynced(() => {
      check();
    });
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') loadedAt.current = Date.now();
    });
    return () => {
      clearTimeout(t);
      off();
      sub.remove();
    };
  }, [focused, check]);

  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
  }, []);

  if (!pill) return null;

  if (pill.kind === 'new') {
    const line = pill.since ? `Last ones came in at ${clock(pill.since)} · now ${pill.total.toLocaleString()}` : 'Today’s first steps are in';
    return (
      <Animated.View
        style={[styles.newPill, compact && styles.compact, { opacity: fade }]}
        accessibilityLiveRegion="polite"
        accessible
        accessibilityLabel={`${pill.added.toLocaleString()} steps just arrived. ${line}`}
      >
        <CheckIcon size={16} weight="bold" color={colors.green} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            +{pill.added.toLocaleString()} steps just arrived
          </Text>
          {!compact && (
            <Text style={styles.line} numberOfLines={1}>
              {line}
            </Text>
          )}
          {compact && pill.since && (
            <Text style={styles.line} numberOfLines={1}>
              last at {clock(pill.since)}
            </Text>
          )}
        </View>
      </Animated.View>
    );
  }

  const openHealth = () => {
    noteStepFresh('pill_check');
    if (Platform.OS === 'ios') Linking.openURL('x-apple-health://').catch(() => {});
    else if (health.openSettings) health.openSettings();
    else Linking.openSettings().catch(() => {});
  };
  const syncAgain = () => {
    noteStepFresh('pill_sync');
    loadedAt.current = Date.now();
    syncAllChallenges(health, { force: true })
      .catch(() => {})
      .finally(check);
  };
  const logWorkout = () => {
    noteStepFresh('pill_log');
    navigation.navigate('Move', { log: true });
  };
  const last = `${when(pill.lastAt)} (${pill.lastSteps.toLocaleString()})`;
  return (
    <View style={[styles.zeroPill, compact && styles.compact]} accessibilityLiveRegion="polite">
      <View style={styles.zeroHead}>
        <SneakerMoveIcon size={16} weight="bold" color={colors.amber} />
        <Text style={[styles.title, { flex: 1 }]}>{IPAD ? 'Nothing new in Health on this iPad today' : 'Health hasn’t sent today’s steps yet'}</Text>
      </View>
      <Text style={styles.line}>
        {IPAD
          ? `Last steps Hound saw: ${last}. Add steps or a workout in the Health app, or log a workout here.`
          : `Last steps Hound saw: ${last}. Your boards show 0 for today until they come.`}
      </Text>
      <View style={styles.buttons}>
        <Pressable onPress={openHealth} style={[styles.button, styles.primary]} accessibilityRole="button">
          <Text style={styles.primaryText}>{IPAD ? 'Open Health' : 'Check Health'}</Text>
        </Pressable>
        <Pressable onPress={IPAD ? logWorkout : syncAgain} style={[styles.button, styles.secondary]} accessibilityRole="button">
          <Text style={styles.secondaryText}>{IPAD ? 'Log a workout' : 'Sync again'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    newPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 10,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: withAlpha(colors.green, 0.6),
      backgroundColor: withAlpha(colors.green, 0.14),
    },
    zeroPill: {
      gap: 6,
      marginTop: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: withAlpha(colors.amber, 0.6),
      backgroundColor: withAlpha(colors.amber, 0.14),
    },
    compact: { marginTop: 0 },
    zeroHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    line: { fontSize: 12, color: withAlpha(colors.text, 0.72) },
    buttons: { flexDirection: 'row', gap: 8, marginTop: 4 },
    button: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    primary: { backgroundColor: colors.amber },
    primaryText: { fontFamily: font.heading, fontSize: 13, color: '#1c1b2e' },
    secondary: { borderWidth: 1, borderColor: withAlpha(colors.text, 0.25) },
    secondaryText: { fontFamily: font.heading, fontSize: 13, color: colors.text },
  });
}
