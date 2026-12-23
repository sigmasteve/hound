import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { ArrowLeftIcon } from 'phosphor-react-native';
import { HomeButton } from '../components/HomeButton';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useStayAwake } from '../lib/stayAwake';
import { playSound } from '../celebrate/feedback';
import { offlineEnabled } from '../offline/offlineConfig';
import { isNetworkError, reportNetworkFailure } from '../offline/network';
import { STRETCH_OPEN, STRETCH_OPEN_MAX_MIN, clockMS } from './move';
import { MusicButtons } from '../components/MusicButtons';
import { cancelMoveSession, finishMoveSession, getMoveRates, saveSessionOffline, startMoveSession, type MoveFinish } from './moveApi';
import { MoveFinishView, MoveSavedOffline } from './MoveParts';
import { StretchHound, useStretchHoundName } from './StretchHound';
import { noteStretch } from './stretchApi';
import { getOpenStretch, saveOpenStretch, type OpenStretch } from './openStretch';

// Just stretch (C11 on the design canvas; Steve, Dec 2026: "make sure I can
// also just have an open start stretching session. I like to stretch while
// watching a show or movie"): no list, a clock and your hound on a mat.
// The server times it like any routine (ref 'stretch_open', counted as
// stretching) and stops its points at stretch_config.open_max_min (60). The
// session is kept on the phone, so closing Hound or the phone locking for
// the length of a show doesn't lose it: opening Just stretch again picks it
// up where the clock is. At 90 minutes it asks if you're still going.

const CHIME_KEY = 'hound.stretch.chime';
const ASK_AT_SEC = 90 * 60;
const AREAS = ['Hips', 'Hamstrings', 'Back', 'Shoulders', 'Calves', 'Quads', 'Neck', 'Chest'];
const CHIMES = [0, 2, 5];

type Saved = OpenStretch;

export { getOpenStretch };

export function MoveStretchOpenScreen({ onBack }: { onBack: () => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const name = useStretchHoundName();
  const [state, setState] = useState<Saved | null | undefined>(undefined);
  const [tick, setTick] = useState(Date.now());
  const [chime, setChime] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MoveFinish | null>(null);
  const [queued, setQueued] = useState<number | null>(null);
  const asked = useRef(false);
  // Stretching's Move points a minute (move_rates, Admin's; 65 to start).
  const [rate, setRate] = useState<number | null>(null);
  useEffect(() => {
    getMoveRates()
      .then((r) => setRate(r.rates.find((x) => x.activity === 'stretching')?.perMin ?? null))
      .catch(() => {});
  }, []);
  const lastChime = useRef(0);

  useEffect(() => {
    getOpenStretch().then((s) => setState(s));
    AsyncStorage.getItem(CHIME_KEY)
      .then((v) => setChime(v ? Number(v) || 0 : 0))
      .catch(() => {});
  }, []);

  const save = (s: Saved | null) => {
    setState(s);
    saveOpenStretch(s);
  };

  const running = !!state && state.resumedAt != null && !result && queued === null;
  const secs = state ? state.banked + (state.resumedAt ? (tick - state.resumedAt) / 1000 : 0) : 0;
  // The screen stays on only with the chime on (it can't chime asleep);
  // otherwise the phone can lock through the show and the clock keeps time.
  useStayAwake(running && chime > 0);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setTick(Date.now()), 500);
    const sub = AppState.addEventListener('change', () => setTick(Date.now()));
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [running]);

  // The chime to switch: every 2 or 5 minutes while it's on screen.
  useEffect(() => {
    if (!running || chime <= 0) return;
    const n = Math.floor(secs / (chime * 60));
    if (n > 0 && n !== lastChime.current) {
      if (lastChime.current !== 0) {
        playSound('chime');
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
      lastChime.current = n;
    }
  }, [secs, running, chime]);

  // Still going at 90 minutes?
  useEffect(() => {
    if (!running || asked.current || secs < ASK_AT_SEC) return;
    asked.current = true;
    Alert.alert('Still stretching?', `Your points stop at ${STRETCH_OPEN_MAX_MIN} minutes, and a session over 4 hours isn't saved.`, [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Finish', onPress: () => finish() },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secs, running]);

  const start = async () => {
    setError(null);
    setBusy(true);
    try {
      // One going already (a tap before it loaded): carry on with it.
      const going = await getOpenStretch();
      if (going) {
        setTick(Date.now());
        setState(going);
        return;
      }
      let id: string;
      try {
        id = (await startMoveSession('routine', STRETCH_OPEN)).id;
      } catch (e) {
        if (!(offlineEnabled() && isNetworkError(e))) throw e;
        reportNetworkFailure();
        id = 'offline';
      }
      const now = Date.now();
      setTick(now);
      save({
        session: id,
        startedAt: now,
        banked: 0,
        resumedAt: now,
        areas: [],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start.');
    } finally {
      setBusy(false);
    }
  };

  const pause = () => {
    if (!state) return;
    const now = Date.now();
    setTick(now);
    save({
      ...state,
      banked: state.banked + (state.resumedAt ? (now - state.resumedAt) / 1000 : 0),
      resumedAt: null,
    });
  };
  const resume = () => {
    if (!state) return;
    const now = Date.now();
    setTick(now);
    save({ ...state, resumedAt: now });
  };

  // Finish is always there; a session under 30 seconds isn't saved, and
  // says so (Steve, Dec 2026: it looked disabled at 0:27, then came on).
  const finishTap = () => {
    if (secs >= 30) return finish();
    Alert.alert('Too short to save', 'A stretch counts from 30 seconds.', [
      { text: 'Keep going', style: 'cancel' },
      {
        text: 'Stop, don’t save',
        style: 'destructive',
        onPress: () => {
          if (state && state.session !== 'offline') cancelMoveSession(state.session).catch(() => {});
          save(null);
          onBack();
        },
      },
    ]);
  };

  const finish = async () => {
    if (!state || busy) return;
    setBusy(true);
    const now = Date.now();
    const total = state.banked + (state.resumedAt ? (now - state.resumedAt) / 1000 : 0);
    const mins = Math.max(1, Math.round(total / 60));
    const saveOffline = async () => {
      await saveSessionOffline({
        kind: 'routine',
        ref: STRETCH_OPEN,
        startedAt: new Date(state.startedAt),
        endedAt: new Date(now),
        minutes: Math.min(mins, STRETCH_OPEN_MAX_MIN),
        hard: false,
        sets: null,
        label: 'Just stretch',
      });
      setQueued(Math.min(mins, STRETCH_OPEN_MAX_MIN));
    };
    try {
      if (state.session === 'offline') await saveOffline();
      else setResult(await finishMoveSession(state.session, mins, false, null));
      if (state.areas.length) noteStretch('open_areas', state.areas.join(',').slice(0, 40));
      save(null);
    } catch (e) {
      if (offlineEnabled() && isNetworkError(e)) {
        reportNetworkFailure();
        await saveOffline();
        save(null);
      } else {
        setError(e instanceof Error ? e.message : 'Could not save it.');
        // A session the server closed (over 4 hours) can't be saved.
        if (e instanceof Error && /closed|isn.t yours|wasn.t saved/.test(e.message)) save(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const back = () => {
    if (!state || result || queued !== null) return onBack();
    Alert.alert('Leave your stretch?', 'It keeps going: open Just stretch again to finish it. Or stop it without saving.', [
      { text: 'Keep it going', onPress: onBack },
      {
        text: 'Stop, don’t save',
        style: 'destructive',
        onPress: () => {
          if (state.session !== 'offline') cancelMoveSession(state.session).catch(() => {});
          save(null);
          onBack();
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const setChimeTo = (c: number) => {
    setChime(c);
    lastChime.current = c > 0 ? Math.floor(secs / (c * 60)) : 0;
    AsyncStorage.setItem(CHIME_KEY, String(c)).catch(() => {});
  };
  const toggleArea = (a: string) => {
    if (!state) return;
    save({
      ...state,
      areas: state.areas.includes(a) ? state.areas.filter((x) => x !== a) : [...state.areas, a],
    });
  };

  const mins = Math.floor(secs / 60);
  const capped = mins >= STRETCH_OPEN_MAX_MIN;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Pressable onPress={back} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          <ArrowLeftIcon size={20} color={colors.accentActive} />
        </Pressable>
        <Text style={[text.h4, { flex: 1, textAlign: 'center' }]}>Just stretch</Text>
        <View style={{ width: 20 }} />
        <HomeButton />
      </View>
      {state === undefined ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : queued !== null ? (
        <View style={styles.body}>
          <MoveSavedOffline title="Just stretch" minutes={queued} activity="stretching" />
        </View>
      ) : result ? (
        <View style={styles.body}>
          <MoveFinishView title="Just stretch" result={result} timed />
          {mins > STRETCH_OPEN_MAX_MIN && <Text style={[styles.small, { textAlign: 'center' }]}>Points count the first {STRETCH_OPEN_MAX_MIN} minutes of a session.</Text>}
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.stage}>
            <StretchHound size={170} mat={withAlpha(colors.amber, 0.45)} />
          </View>
          <View style={{ alignItems: 'center', gap: 2 }}>
            <Text
              style={[
                styles.kicker,
                {
                  color: state ? (running ? colors.amber : withAlpha(colors.text, 0.55)) : colors.amber,
                },
              ]}
            >
              {!state ? 'A CLOCK AND YOU' : running ? 'STRETCHING' : 'PAUSED'}
            </Text>
            <Text style={styles.clock}>{clockMS(secs)}</Text>
            <Text style={styles.small}>
              {!state
                ? `No list. Stretch however you like, ${name} keeps you company.`
                : capped
                  ? `Points count the first ${STRETCH_OPEN_MAX_MIN} minutes`
                  : rate
                    ? `Counts as stretching: ${rate} Move points a minute`
                    : 'Counts as stretching, for Move points'}
            </Text>
          </View>
          <MusicButtons
            place="stretch"
            label="YOUR MUSIC"
            border={withAlpha(colors.amber, 0.35)}
            bg={withAlpha(colors.text, 0.04)}
            ink={colors.text}
          />
          {state && (
            <View style={{ gap: 6 }}>
              <Text style={styles.label}>What you’ve stretched (if you like)</Text>
              <View style={styles.chips}>
                {AREAS.map((a) => {
                  const on = state.areas.includes(a);
                  return (
                    <Pressable
                      key={a}
                      onPress={() => toggleArea(a)}
                      style={[
                        styles.chip,
                        on && {
                          borderColor: colors.amber,
                          backgroundColor: withAlpha(colors.amber, 0.16),
                        },
                      ]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                    >
                      <Text style={[styles.chipText, on && { color: colors.amber }]}>{a}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
          <View style={styles.row}>
            <Text style={[styles.body0, { flex: 1 }]}>Chime to switch</Text>
            {CHIMES.map((c) => (
              <Pressable
                key={c}
                onPress={() => setChimeTo(c)}
                style={[
                  styles.chip,
                  chime === c && {
                    borderColor: colors.accent,
                    backgroundColor: withAlpha(colors.accent, 0.16),
                  },
                ]}
                accessibilityRole="radio"
                accessibilityState={{ selected: chime === c }}
              >
                <Text style={[styles.chipText, chime === c && { color: colors.accentActive }]}>{c === 0 ? 'Off' : `${c} min`}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.small}>
            {chime > 0 ? 'The screen stays on so it can chime.' : 'Lock your phone if you like: the clock keeps going, and Hound remembers it if you close the app.'}
          </Text>
          {error && <Text style={styles.error}>{error}</Text>}
        </ScrollView>
      )}
      <View style={styles.pinned}>
        {result || queued !== null ? (
          <Button label="Done" variant="primary" block onPress={onBack} />
        ) : !state ? (
          <Button label={busy ? 'Starting…' : 'Start stretching'} variant="primary" block disabled={busy || state === undefined} onPress={start} />
        ) : (
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button label={running ? 'Pause' : 'Resume'} block style={{ flex: 1 }} disabled={busy} onPress={running ? pause : resume} />
              <Button label={busy ? 'Saving…' : 'Finish'} variant="primary" block style={{ flex: 1 }} disabled={busy} onPress={finishTap} />
            </View>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 8,
      gap: 12,
    },
    body: { flex: 1, paddingHorizontal: 16, gap: 8 },
    scroll: { paddingHorizontal: 16, paddingBottom: 16, gap: 14 },
    stage: {
      borderRadius: 20,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'flex-end',
      paddingTop: 24,
      paddingBottom: 10,
    },
    kicker: {
      fontSize: 12.5,
      fontFamily: font.headingSemibold,
      letterSpacing: 0.8,
    },
    clock: {
      fontSize: 60,
      fontFamily: font.headingSemibold,
      color: colors.text,
      fontVariant: ['tabular-nums'],
    },
    label: {
      fontSize: 12.5,
      fontFamily: font.headingSemibold,
      color: withAlpha(colors.text, 0.6),
    },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 99,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.15),
    },
    chipText: {
      fontSize: 13,
      fontFamily: font.headingSemibold,
      color: withAlpha(colors.text, 0.65),
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 6,
    },
    body0: { fontSize: 14, color: colors.text },
    small: {
      fontSize: 12.5,
      color: withAlpha(colors.text, 0.6),
      textAlign: 'center',
    },
    error: { fontSize: 13, color: colors.amber, textAlign: 'center' },
    pinned: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  });
}
