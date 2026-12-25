import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha } from '../theme/tokens';
import { ACT_ORANGE } from '../games/JoinRows';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { Yard3DProps } from './Yard3D';
import { yardTimeNow, type YardFacts, type YardKey, type YardWorld } from './yardWorld';
import { noteTodayYard } from './todayView';
import { useKennelYard } from './kennelYard';
import type { HoundOutfit } from './outfit';

// The yard's opt-in tour (0441; Steve: "Opt-in first with a guided tour that
// will show what it looks like"). Shown on the next open once Admin's tour
// switch is on, one pop-up an open like What's new. The yard itself, the
// camera moving to each part as the steps go, then Try the yard or Keep
// Classic. Either answer ends it; Customize Today can change it any time.

let Yard3DView: React.ComponentType<Yard3DProps> | null = null;

const STEPS: { focus: YardKey | null; title: string; line: string }[] = [
  { focus: null, title: 'Today, in your hound’s yard', line: 'Everything on Today on one screen, no scrolling.' },
  { focus: null, title: 'Your hound lives here', line: 'It moves all day: hello in the morning, out on your walks, zoomies when you hit your goal.' },
  { focus: 'day', title: 'Your day, over the sky', line: 'Steps, fasting and Move points along the top. Tap it for the rings.' },
  { focus: 'board', title: 'Tap anything in the yard', line: 'The scoreboard is the Move board, the hoop your games, the doghouse your hound.' },
  { focus: 'games', title: 'One thing to do, under it', line: 'The most urgent thing waits under the yard: a turn, a request, today’s run.' },
];

export function YardTour({ name, look, outfit, onAnswer }: { name: string; look: HoundLook; outfit?: HoundOutfit | null; onAnswer: (a: 'yes' | 'no') => void }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const w = Math.min(420, width - 40);
  const h = Math.round(w * 0.82);
  const [at, setAt] = useState(0);
  const [world, setWorld] = useState<YardWorld | null>(null);

  useEffect(() => {
    noteTodayYard('tour_shown');
  }, []);
  useEffect(() => {
    const f = STEPS[at].focus;
    world?.focus(f === 'day' ? null : f);
  }, [at, world]);
  // The step about your hound plays its zoomies.
  const zoomies = at === 1 ? 1 : 0;

  // Their own hound, house and garden, as the yard will show them.
  const ky = useKennelYard();
  const facts: YardFacts = useMemo(
    () => ({ name, look, outfit, house: ky.house, garden: ky.garden, board: { place: '6th', placeOf: '6th', count: null, line: '420 to 5th' }, pennant: '#e0a92a', turns: 2, pair: true, train: true, time: yardTimeNow(),
      life: { on: true, out: false, muddy: false, nag: null, turns: true, garden: !!ky.garden?.some(Boolean), evening: false, night: false, hello: 0, zoomies, wake: 0 } }),
    [name, look, outfit, ky.house, ky.garden, zoomies],
  );
  if (!Yard3DView) Yard3DView = require('./Yard3D').Yard3D as React.ComponentType<Yard3DProps>;
  const View3D = Yard3DView;
  const step = STEPS[at];
  const last = at === STEPS.length - 1;

  return (
    <Modal transparent animationType="fade" onRequestClose={() => onAnswer('no')}>
      <View style={styles.back}>
        <View style={[styles.card, { width: w + 20, backgroundColor: colors.surface }]}>
          <Text style={[styles.badge, { color: '#a87822' }]}>NEW · TRY IT</Text>
          <View style={[styles.yard, { width: w, height: h }]}>
            <View3D w={w} h={h} facts={facts} onWorld={setWorld} />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>{step.title}</Text>
          <Text style={[styles.line, { color: withAlpha(colors.text, 0.7) }]}>{step.line}</Text>
          <View style={styles.dots}>
            {STEPS.map((_, i) => (
              <View key={i} style={[styles.dotStep, { backgroundColor: i === at ? ACT_ORANGE : withAlpha(colors.text, 0.2) }]} />
            ))}
          </View>
          {last ? (
            <View style={styles.row}>
              <Pressable onPress={() => onAnswer('no')} style={[styles.btn, { backgroundColor: withAlpha(colors.text, 0.08) }]} accessibilityRole="button">
                <Text style={[styles.btnText, { color: colors.text }]}>Keep Classic</Text>
              </Pressable>
              <Pressable onPress={() => onAnswer('yes')} style={[styles.btn, { backgroundColor: ACT_ORANGE }]} accessibilityRole="button">
                <Text style={[styles.btnText, { color: '#fff' }]}>Try the yard</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.row}>
              <Pressable onPress={() => onAnswer('no')} style={styles.skip} accessibilityRole="button">
                <Text style={[styles.btnText, { color: withAlpha(colors.text, 0.6) }]}>Not for me</Text>
              </Pressable>
              <Pressable onPress={() => setAt(at + 1)} style={[styles.btn, { backgroundColor: ACT_ORANGE }]} accessibilityRole="button">
                <Text style={[styles.btnText, { color: '#fff' }]}>Next</Text>
              </Pressable>
            </View>
          )}
          <Text style={[styles.foot, { color: withAlpha(colors.text, 0.5) }]}>You can switch back any time in Customize Today.</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(10,12,20,0.6)', alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 24, padding: 10, paddingBottom: 14, alignItems: 'center', gap: 6 },
  badge: { fontSize: 11, letterSpacing: 1, fontFamily: font.headingSemibold, marginTop: 4 },
  yard: { borderRadius: 18, overflow: 'hidden' },
  title: { fontSize: 18, fontFamily: font.headingSemibold, textAlign: 'center', marginTop: 6, paddingHorizontal: 10 },
  line: { fontSize: 14, fontFamily: font.body, textAlign: 'center', paddingHorizontal: 14 },
  dots: { flexDirection: 'row', gap: 6, marginVertical: 6 },
  dotStep: { width: 7, height: 7, borderRadius: 4 },
  row: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', paddingHorizontal: 10 },
  btn: { flex: 1, borderRadius: 999, paddingVertical: 11, alignItems: 'center' },
  skip: { flex: 1, paddingVertical: 11, alignItems: 'center' },
  btnText: { fontSize: 15, fontFamily: font.headingSemibold },
  foot: { fontSize: 12, fontFamily: font.body, marginTop: 4 },
});
