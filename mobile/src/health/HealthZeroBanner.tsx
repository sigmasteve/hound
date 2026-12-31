import React, { useEffect, useMemo, useState } from 'react';
import { Alert, AppState, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SneakerMoveIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from './HealthContext';
import { useNoticeTurn } from '../components/NoticeSlot';
import { askHealthAgain } from './askAgain';

// "Hound can't see your steps", across the top of Today. When Hound isn't
// allowed to read steps (on iPhone, Steps turned off for Hound in
// Health), Health doesn't say so: it just returns nothing, which looks
// like 0 steps, and every challenge sits at 0 while the phone "syncs".
// So: three days and today with no steps at all means Hound almost
// certainly can't see them. "x" hides it until tomorrow.
const DISMISS_KEY = 'hound:health-zero-dismissed';
const ZERO_DAYS = 3;

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Why it shows: 'zero' no steps for days; 'ask' an iPhone whose Hound has
// no answer from Apple Health at all (0474: a reinstall or a new phone;
// every read fails, which used to keep this banner quiet for exactly the
// people it's for); 'ipad' no steps on an iPad, which counts none itself.
type Why = 'zero' | 'ask' | 'ipad';
const IPAD = Platform.OS === 'ios' && (Platform as { isPad?: boolean }).isPad === true;

export function useHealthZero(): { show: boolean; why: Why; dismiss: () => void; recheck: () => void } {
  const health = useHealthProvider();
  const [why, setWhy] = useState<Why | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const done = (w: Why | null) => {
      if (!cancelled) setWhy(w);
    };
    const check = async () => {
      try {
        const dismissed = await AsyncStorage.getItem(DISMISS_KEY).catch(() => null);
        if (dismissed === dayKey(new Date())) return done(null);
        // No Health Connect at all: HealthConnectCard says so instead.
        if (health.missing) return done(null);
        if (health.canReadNow && !(await health.canReadNow())) {
          // No answer from Apple Health: say so. Otherwise a locked phone
          // can't read at all, which isn't the same thing.
          const ask = health.needsHealthAsk ? await health.needsHealthAsk() : false;
          return done(ask ? 'ask' : null);
        }
        const since = new Date();
        since.setHours(0, 0, 0, 0);
        since.setDate(since.getDate() - ZERO_DAYS);
        const days = await health.getDailyStepsSince(since);
        const total = days.reduce((n, d) => n + (d.steps || 0), 0);
        done(total === 0 ? (IPAD ? 'ipad' : 'zero') : null);
      } catch {
        // Can't tell: say nothing.
      }
    };
    check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [health, tick]);

  const dismiss = () => {
    setWhy(null);
    AsyncStorage.setItem(DISMISS_KEY, dayKey(new Date())).catch(() => {});
  };
  return { show: why != null, why: why ?? 'zero', dismiss, recheck: () => setTick((t) => t + 1) };
}

export function HealthZeroBanner() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const { show, why, dismiss, recheck } = useHealthZero();
  const turn = useNoticeTurn('health', show);
  if (!show || !turn) return null;

  const ios = Platform.OS === 'ios';
  const fix = () => {
    if (why === 'ask') {
      // Apple's own sheet, then read again.
      askHealthAgain(health).finally(recheck);
      return;
    }
    if (why === 'ipad') {
      Alert.alert(
        'Steps on an iPad',
        'An iPad doesn’t count steps by itself, but you can add your steps and workouts in Apple Health on this iPad (Browse → Activity → Steps → Add Data) and Hound reads them. Steps from an iPhone or Apple Watch on the same Apple ID come over too, with Health turned on in iCloud. Or log an activity in Hound.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Health', onPress: () => Linking.openURL('x-apple-health://').catch(() => {}) },
        ],
      );
      return;
    }
    if (!ios) {
      if (health.openSettings) health.openSettings();
      else Linking.openSettings().catch(() => {});
      return;
    }
    Alert.alert(
      'Let Hound see your steps',
      'In the Health app, tap your picture (top right) → Apps → Hound, and turn on Steps, Walking + Running Distance and Workouts. Then come back to Hound: your steps fill in on every challenge.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Health', onPress: () => Linking.openURL('x-apple-health://').catch(() => {}) },
      ],
    );
  };

  const line =
    why === 'ask'
      ? 'Apple Health hasn’t been asked on this phone yet, so your challenges get 0 steps.'
      : why === 'ipad'
        ? `No steps in Apple Health for ${ZERO_DAYS} days. An iPad doesn’t count them, but you can add them.`
        : `${ios ? 'Apple Health' : 'Health Connect'} has shown 0 steps for ${ZERO_DAYS} days, so your challenges are stuck at 0.`;

  return (
    <View style={styles.bar}>
      <SneakerMoveIcon size={18} weight="bold" color={colors.amber} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Hound can’t see your steps</Text>
        <Text style={styles.line}>{line}</Text>
      </View>
      <Pressable onPress={fix} style={styles.button} hitSlop={6} accessibilityRole="button" accessibilityLabel="Fix step access">
        <Text style={styles.buttonText}>{why === 'ask' ? 'Allow' : why === 'ipad' ? 'How' : 'Fix it'}</Text>
      </Pressable>
      <Pressable onPress={dismiss} hitSlop={8} accessibilityRole="button" accessibilityLabel="Hide until tomorrow">
        <XIcon size={16} color={withAlpha(colors.text, 0.6)} />
      </Pressable>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 10,
      backgroundColor: withAlpha(colors.amber, 0.16),
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: withAlpha(colors.amber, 0.45),
    },
    title: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    line: { fontSize: 12, color: withAlpha(colors.text, 0.7) },
    button: {
      minWidth: 64,
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: colors.amber,
    },
    buttonText: { fontFamily: font.heading, fontSize: 13, color: '#1c1b2e' },
  });
}
