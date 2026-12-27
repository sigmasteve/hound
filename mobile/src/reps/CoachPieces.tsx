import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { Text } from '../components/Text';
import { font } from '../theme/tokens';
import { HoundArt } from '../kennel/HoundArt';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { useMyMoonLook } from '../kennel/moonApi';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';
import { playSound, type CelebrateSound } from '../celebrate/feedback';
import { getCelebratePrefs } from '../celebrate/prefs';
import { HAS_SPEECH } from '../health/nativeBuild';
import { coachOf, coachSays, type Coach, type CoachMoment, type CoachPrefs, type CoachSay } from './coach';
import type { Exercise } from './repCount';

// The rep coach's pieces (0348; mock-up claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY):
// your hound in its Kennel look with the coach's badge, its speech bubble,
// the bowl a treat drops into each rep, and the row of paw stamps.

// Your hound, once, for the coach.
let kennelCache: Kennel | null = null;
export function useCoachKennel(): Kennel | null {
  const [k, setK] = useState<Kennel | null>(kennelCache);
  useEffect(() => {
    getKennel()
      .then((x) => {
        kennelCache = x;
        setK(x);
      })
      .catch(() => {});
  }, []);
  return k;
}

// `head`: just its head, for the picker's cards.
export function CoachHound({ kennel, coach, size, cheer, head }: { kennel: Kennel | null; coach: Coach; size: number; cheer?: boolean; head?: boolean }) {
  const moon = useMyMoonLook();
  const c = coachOf(coach);
  return (
    <View style={{ width: size, height: head ? size : size * 1.2 }}>
      {kennel ? (
        <HoundArt
          rank={rankForLevel(levelProgressForXp(kennel.xpTotal).level).id}
          mood={coach === 'hype' || cheer ? 'happy' : 'okay'}
          neckId={kennel.neckId}
          headId={kennel.headId}
          faceId={kennel.faceId}
          coatId={kennel.coatId}
          ears={kennel.ears}
          tail={kennel.tail}
          markings={kennel.markings}
          breedId={kennel.breedId}
          bodyId={kennel.bodyId}
          feetId={kennel.feetId}
          moon={moon}
          wave={!!cheer && !head}
          size={size}
          animate={!!cheer && !head}
          variant={head ? 'avatar' : 'full'}
        />
      ) : (
        <HoundArt rank="pup" mood="happy" size={size} animate={false} variant={head ? 'avatar' : 'full'} />
      )}
      <View
        style={[
          styles.badge,
          head ? { right: -4, bottom: -2 } : { right: size * 0.14, top: size * 0.42 },
          { backgroundColor: c.tint, width: size * (head ? 0.42 : 0.28), height: size * (head ? 0.42 : 0.28), borderRadius: size },
        ]}
      >
        <Text style={{ fontSize: size * (head ? 0.22 : 0.15) }}>{c.icon}</Text>
      </View>
    </View>
  );
}

const BUBBLE: Record<Coach, { bg: string; fg: string; edge: string }> = {
  hype: { bg: '#ffffff', fg: '#221a12', edge: '#ffd166' },
  drill: { bg: '#ff6b3d', fg: '#ffffff', edge: '#ffb199' },
  roast: { bg: '#1d1b2b', fg: '#ffffff', edge: '#b18cff' },
};

// What the hound says, fading in and out.
export function CoachBubble({ say, coach, size = 19, maxWidth = 250 }: { say: { text: string; id: number } | null; coach: Coach; size?: number; maxWidth?: number }) {
  const op = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(say);
  useEffect(() => {
    if (say) {
      setShown(say);
      op.setValue(0);
      Animated.spring(op, { toValue: 1, useNativeDriver: true, friction: 6, tension: 120 }).start();
    } else {
      Animated.timing(op, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => setShown(null));
    }
  }, [say?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown) return null;
  const b = BUBBLE[coach];
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[
        styles.bubble,
        { maxWidth, backgroundColor: b.bg, borderColor: b.edge, opacity: op, transform: [{ scale: op.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] },
      ]}
    >
      <Text style={{ color: b.fg, fontSize: size, lineHeight: size * 1.2, fontFamily: font.headingSemibold }}>{shown.text}</Text>
    </Animated.View>
  );
}

// The hound's bowl: a treat in it for each rep, up to the set's goal.
export function TreatBowl({ n, target, name, width = 130 }: { n: number; target: number; name: string; width?: number }) {
  const shown = Math.min(n, Math.max(target, 1), 30);
  const per = 6;
  const treats = Array.from({ length: shown }, (_, i) => {
    const row = Math.floor(i / per);
    const col = i % per;
    return { x: -44 + col * 17 + (row % 2) * 8, y: -4 - row * 10, rot: ((i * 37) % 60) - 30, c: ['#e0a94f', '#c98a4a', '#f2c46d'][i % 3] };
  });
  const label = name.toUpperCase().slice(0, 10);
  return (
    <Svg width={width} height={width * 0.62} viewBox="-70 -50 140 86" accessibilityLabel={`${n} of ${target} treats in ${name}'s bowl`}>
      <G>
        {treats.map((t, i) => (
          <G key={i} transform={`translate(${t.x} ${t.y}) rotate(${t.rot})`}>
            <Rect x={-7} y={-3} width={14} height={6} rx={3} fill={t.c} />
            <Circle cx={-7} cy={-2.5} r={3.4} fill={t.c} />
            <Circle cx={-7} cy={2.5} r={3.4} fill={t.c} />
            <Circle cx={7} cy={-2.5} r={3.4} fill={t.c} />
            <Circle cx={7} cy={2.5} r={3.4} fill={t.c} />
          </G>
        ))}
      </G>
      <Path d="M-62,0 L62,0 L50,26 Q0,34 -50,26 Z" fill="#7b6ee0" />
      <Path d="M-62,0 L62,0" stroke="#a79cf2" strokeWidth={5} strokeLinecap="round" />
      <SvgText x={0} y={20} textAnchor="middle" fontSize={11} fontWeight="800" fill="#fff" letterSpacing={1}>
        {label}
      </SvgText>
    </Svg>
  );
}

export function Paw({ size = 15, color = '#ffd166' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      <Ellipse cx={10} cy={13.5} rx={5.2} ry={4.4} fill={color} />
      <Circle cx={4} cy={8} r={2.3} fill={color} />
      <Circle cx={8} cy={4.5} r={2.3} fill={color} />
      <Circle cx={12.5} cy={4.5} r={2.3} fill={color} />
      <Circle cx={16} cy={8} r={2.3} fill={color} />
    </Svg>
  );
}

// A paw stamp for each rep, a × for each one too shallow to count, then
// empty rings up to the goal.
export function PawRow({ marks, target, size = 15 }: { marks: ('rep' | 'shallow')[]; target: number; size?: number }) {
  const reps = marks.filter((m) => m === 'rep').length;
  const shown = marks.slice(-24);
  const empty = Math.max(0, Math.min(24 - shown.length, target - reps));
  return (
    <View style={styles.paws} accessibilityLabel={`${reps} reps, ${marks.length - reps} too shallow`}>
      {shown.map((m, i) =>
        m === 'rep' ? (
          <Paw key={i} size={size} />
        ) : (
          <Text key={i} style={[styles.miss, { fontSize: size * 0.9, width: size }]}>
            ×
          </Text>
        ),
      )}
      {Array.from({ length: empty }, (_, i) => (
        <View key={`e${i}`} style={[styles.ring, { width: size * 0.7, height: size * 0.7, borderRadius: size }]} />
      ))}
    </View>
  );
}

const SOUND: Record<NonNullable<CoachSay['sound']>, CelebrateSound> = { yip: 'repsYip', bark: 'repsBark', whine: 'repsWhine', howl: 'repsHowl' };

// Say a line out loud (1.4.0): a big one (a form tip, the last reps, the
// goal) cuts in; a chatty one waits its turn, and is dropped while the last
// is still being said, so the voice never falls behind the reps. Hound's
// sound setting turns it off with every other sound.
let spokeUntil = 0;
export function speakLine(text: string, big: boolean) {
  if (!HAS_SPEECH) return;
  const now = Date.now();
  if (!big && now < spokeUntil) return;
  getCelebratePrefs()
    .then((c) => {
      if (!c.sounds) return;
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const Speech = require('expo-speech') as typeof import('expo-speech');
      if (big) Speech.stop();
      spokeUntil = Date.now() + 400 + text.length * 70;
      Speech.speak(text.replace(/[^\p{L}\p{N}\s.,!?'’-]/gu, ''), { rate: 1.05, pitch: 1.1 });
    })
    .catch(() => {});
}

// The coach's voice: tell it what happened and it picks the line, shows
// it for a few seconds, plays its sound and buzzes. A line that must be
// seen (a form tip, the last reps) isn't covered by a chatty one for 1.5 s.
export function useCoachVoice({ prefs, coach, ex, name }: { prefs: CoachPrefs; coach: Coach; ex: Exercise; name: string }) {
  const [say, setSay] = useState<{ text: string; id: number } | null>(null);
  const seq = useRef(Math.floor(Math.random() * 7));
  const shownAt = useRef<{ t: number; big: boolean }>({ t: 0, big: false });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const tell = useCallback(
    (m: CoachMoment, opts: { quietBuzz?: boolean } = {}) => {
      const p = prefsRef.current;
      if ((m.kind === 'rep' || m.kind === 'best') && p.buzz && !opts.quietBuzz) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const line = coachSays(coach, m, { name, ex, seq: seq.current++ });
      if (!line) return;
      const now = Date.now();
      const busy = shownAt.current.big && now - shownAt.current.t < 1500;
      if (line.sound && p.sounds) playSound(SOUND[line.sound]);
      if (busy && !line.big) return;
      shownAt.current = { t: now, big: line.big };
      setSay({ text: line.text, id: now });
      if (p.voice) speakLine(line.text, line.big);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSay(null), line.big ? 3200 : 2400);
    },
    [coach, ex, name],
  );
  return { say, tell };
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  bubble: {
    borderWidth: 2.5,
    borderRadius: 20,
    borderBottomLeftRadius: 6,
    paddingHorizontal: 15,
    paddingVertical: 11,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  paws: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 4 },
  miss: { color: '#ffb020', fontFamily: font.headingSemibold, textAlign: 'center' },
  ring: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.45)' },
});
