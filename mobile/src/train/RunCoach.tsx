import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha } from '../theme/tokens';
import { buzz, playSound } from '../celebrate/feedback';
import { distanceUnit } from '../units/distance';
import { paceClock, type Step } from './plan';
import { getCoachWorkout, noteRacePlan, setCoachWorkout, type CoachWorkout } from './trainApi';

// The plan's workout while Record runs (0404; Rt4 of
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): the step you're on, how much of
// it is left, the next one, and your hound's bark and a buzz at each change
// (Steve: "Coaching in the ear, YES. Put it in the next build, but I'll take
// the barks now"). Spoken steps are the 1.4.0 build's (expo-speech, with the
// pace pings' voice). Steps go by
// moving time or distance from where the last one ended; where each began is
// kept on the phone with the recording, so leaving the screen keeps the place.

const KIND_COLOR: Record<Step['k'], string> = {
  warm: '#4fbf7a',
  easy: '#4fbf7a',
  run: '#e8892b',
  walk: '#4f8fe0',
  fast: '#d6453d',
  recover: '#4f8fe0',
  tempo: '#8b6fd6',
  cool: '#4fbf7a',
  race: '#e0b84f',
};

interface Place {
  idx: number;
  startMs: number;
  startM: number;
}
const placeKey = (startedAt: number) => `hound.train.place.${startedAt}`;

function left(step: Step, place: Place, ms: number, m: number, unit: 'mi' | 'km'): string {
  if (step.by === 's') {
    const s = Math.max(0, Math.ceil(step.n - (ms - place.startMs) / 1000));
    return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} to go` : `${s} s to go`;
  }
  const rest = Math.max(0, step.n - (m - place.startM));
  if (rest < 1000) return `${Math.round(rest / 10) * 10} m to go`;
  return `${(unit === 'km' ? rest / 1000 : rest / 1609.344).toFixed(2)} ${unit} to go`;
}

export function RunCoach({ startedAt, ms, distanceM }: { startedAt: number; ms: number; distanceM: number }) {
  const { colors } = useTheme();
  const unit = distanceUnit();
  const [w, setW] = useState<CoachWorkout | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const cw = await getCoachWorkout();
      if (!live || !cw || !cw.steps.length) return;
      let p: Place = { idx: 0, startMs: 0, startM: 0 };
      try {
        const saved = await AsyncStorage.getItem(placeKey(startedAt));
        if (saved) p = JSON.parse(saved);
      } catch {
        // From the start.
      }
      if (!live) return;
      setW(cw);
      setPlace(p);
      loaded.current = true;
    })();
    return () => {
      live = false;
    };
  }, [startedAt]);

  // Move on as each step is done.
  useEffect(() => {
    if (!w || !place || place.idx >= w.steps.length) return;
    let p = place;
    let moved = false;
    while (p.idx < w.steps.length) {
      const st = w.steps[p.idx];
      const doneIt = st.by === 's' ? ms - p.startMs >= st.n * 1000 : distanceM - p.startM >= st.n;
      if (!doneIt) break;
      p = { idx: p.idx + 1, startMs: ms, startM: distanceM };
      moved = true;
    }
    if (!moved) return;
    setPlace(p);
    AsyncStorage.setItem(placeKey(startedAt), JSON.stringify(p)).catch(() => {});
    noteRacePlan('coach_step');
    if (p.idx >= w.steps.length) {
      playSound('repsHowl');
      buzz('success');
    } else {
      const next = w.steps[p.idx];
      playSound(next.k === 'fast' || next.k === 'race' || next.k === 'tempo' ? 'repsBark' : 'repsYip');
      buzz(next.k === 'fast' ? 'success' : 'light');
    }
  }, [w, place, ms, distanceM, startedAt]);

  if (!w || !place) return null;
  const finished = place.idx >= w.steps.length;
  const step = finished ? null : w.steps[place.idx];
  const next = finished ? null : w.steps[place.idx + 1];
  const col = step ? KIND_COLOR[step.k] : '#4fbf7a';
  const share = step ? Math.min(1, step.by === 's' ? (ms - place.startMs) / 1000 / step.n : (distanceM - place.startM) / step.n) : 1;
  const same = step ? w.steps.filter((x) => x.k === step.k) : [];
  const nOf = step && same.length > 1 && (step.k === 'fast' || step.k === 'run') ? ` · ${same.indexOf(step) + 1} of ${same.length}` : '';

  return (
    <View style={[styles.card, { backgroundColor: withAlpha(col, 0.16), borderColor: withAlpha(col, 0.5) }]}>
      <View style={styles.row}>
        <Text style={[styles.kicker, { color: colors.text }]}>{finished ? 'WORKOUT DONE' : `NOW${nOf}`}</Text>
        <View style={{ flex: 1 }} />
        <Text style={[styles.small, { color: withAlpha(colors.text, 0.65) }]} numberOfLines={1}>{w.title}</Text>
        <Pressable
          onPress={() => {
            setCoachWorkout(null);
            setW(null);
          }}
          hitSlop={10}
          accessibilityLabel="Stop coaching"
        >
          <XIcon size={16} color={withAlpha(colors.text, 0.6)} />
        </Pressable>
      </View>
      {step ? (
        <>
          <Text style={[styles.big, { color: colors.text }]}>{step.label}</Text>
          <View style={[styles.track, { backgroundColor: withAlpha(colors.text, 0.12) }]}>
            <View style={[styles.fill, { width: `${Math.max(2, share * 100)}%`, backgroundColor: col }]} />
          </View>
          <Text style={[styles.small, { color: colors.text }]}>
            {left(step, place, ms, distanceM, unit)}
            {w.target.pace_s && (step.k === 'easy' || step.k === 'race') ? ` · about ${paceClock(w.target.pace_s, unit)} /${unit}` : ''}
            {w.target.hr_max && step.k === 'easy' ? ` · ❤ under ${w.target.hr_max}` : ''}
          </Text>
          {next ? <Text style={[styles.small, { color: withAlpha(colors.text, 0.6) }]}>Next: {next.label}</Text> : <Text style={[styles.small, { color: withAlpha(colors.text, 0.6) }]}>Last part</Text>}
        </>
      ) : (
        <Text style={[styles.body, { color: colors.text }]}>That’s the workout. Hold to finish when you’re ready: it ticks today’s plan.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, padding: 12, gap: 6, borderWidth: 1.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kicker: { fontFamily: font.headingSemibold, fontSize: 11.5, letterSpacing: 0.8 },
  big: { fontFamily: font.headingSemibold, fontSize: 20 },
  body: { fontSize: 15, lineHeight: 20 },
  small: { fontSize: 13, lineHeight: 18, flexShrink: 1 },
  track: { height: 8, borderRadius: 4 },
  fill: { height: 8, borderRadius: 4 },
});

// Over Record's pick: the workout it will coach, and a way to drop it.
export function CoachPickBanner({ onKind }: { onKind?: (k: 'run' | 'walk') => void }) {
  const { colors } = useTheme();
  const [w, setW] = useState<CoachWorkout | null>(null);
  useEffect(() => {
    getCoachWorkout().then((cw) => {
      setW(cw);
      if (cw && onKind) onKind(cw.steps.some((s) => s.k === 'walk') && !cw.steps.some((s) => s.k === 'run' || s.k === 'easy' || s.k === 'fast') ? 'walk' : 'run');
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!w) return null;
  return (
    <View style={[styles.card, { backgroundColor: withAlpha(colors.accent, 0.12), borderColor: withAlpha(colors.accent, 0.4) }]}>
      <View style={styles.row}>
        <Text style={[styles.kicker, { color: colors.accentActive }]}>YOUR PLAN’S WORKOUT</Text>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => { setCoachWorkout(null); setW(null); }} hitSlop={10} accessibilityLabel="Record without the workout">
          <XIcon size={16} color={withAlpha(colors.text, 0.6)} />
        </Pressable>
      </View>
      <Text style={[styles.big, { color: colors.text }]}>{w.title}</Text>
      <Text style={[styles.small, { color: withAlpha(colors.text, 0.7) }]}>
        {w.steps.length > 2 ? `${w.steps.length} parts` : 'One steady part'}: your hound barks at each change and your phone buzzes.
      </Text>
    </View>
  );
}
