import React from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/Text';
import { font, withAlpha } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';
import { HoundArt } from '../kennel/HoundArt';
import type { Kennel } from '../kennel/kennelApi';
import { tabColor, type TabKind } from './tabColors';
import type { WindowRect } from './tabRects';

// What's new for the five tabs (Steve, Dec 2026: "Let's do a what's new tour
// ... Build the tour as drawn"; Tour1-Tour3 on the design canvas). Today's
// tours sit inside its scroll; the tab bar is outside it, so this one covers
// the whole window: everything dims but the tab the step means, which glows
// in its colour, and your hound points at it from just above the bar.
// Tapping the glowing tab counts as Next.

export interface TabsTourStep {
  key: string;
  title?: string;
  text: string;
  chips?: { label: string; kind: TabKind }[];
}

const DIM = 'rgba(8,9,16,0.74)';

export function TabsTour({
  steps,
  at,
  rect,
  kennel,
  onNext,
  onSkip,
}: {
  steps: TabsTourStep[];
  at: number;
  rect: WindowRect;
  kennel: Kennel | null;
  onNext: () => void;
  onSkip: () => void;
}) {
  const { mode } = useTheme();
  const { width: W, height: H } = useWindowDimensions();
  const step = steps[at];
  const last = at >= steps.length - 1;
  const kind = (step.key.replace('tab:', '') as TabKind) ?? 'hound';
  const c = tabColor(kind, mode);
  // The words in the tab's colour, deep enough to read on the white tip.
  const ink = tabColor(kind, 'light');
  const pad = 3;
  const r = { x: rect.x - pad, y: rect.y - pad, w: rect.w + pad * 2, h: rect.h + pad * 2 };
  const arrowX = Math.min(W - 40, Math.max(28, r.x + r.w / 2 - 11));
  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={onSkip}>
      <View style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true}>
        <View style={[styles.dim, { left: 0, top: 0, width: W, height: Math.max(0, r.y) }]} />
        <View style={[styles.dim, { left: 0, top: r.y + r.h, width: W, height: Math.max(0, H - r.y - r.h) }]} />
        <View style={[styles.dim, { left: 0, top: r.y, width: Math.max(0, r.x), height: r.h }]} />
        <View style={[styles.dim, { left: r.x + r.w, top: r.y, width: Math.max(0, W - r.x - r.w), height: r.h }]} />
        <Pressable
          onPress={onNext}
          style={[styles.ring, { left: r.x, top: r.y, width: r.w, height: r.h, borderColor: c, shadowColor: c, backgroundColor: withAlpha(c, 0.16) }]}
          accessibilityRole="button"
          accessibilityLabel={last ? 'Got it' : 'Next'}
        />
        <View style={[styles.wrap, { bottom: H - r.y + 16 }]}>
          <View style={styles.row}>
            <View style={styles.hound} pointerEvents="none">
              <HoundArt
                rank="pup"
                mood="happy"
                size={72}
                animate={false}
                variant="avatar"
                coatId={kennel?.coatId}
                ears={kennel?.ears}
                markings={kennel?.markings}
                headId={kennel?.headId}
                faceId={kennel?.faceId}
                breedId={kennel?.breedId}
              />
            </View>
            <View style={styles.tip} accessibilityLiveRegion="polite">
              <Text style={styles.badge}>
                New in Hound · {at + 1} of {steps.length}
              </Text>
              {step.title ? <Text style={[styles.title, { color: ink }]}>{step.title}</Text> : null}
              <Text style={styles.text}>{step.text}</Text>
              {step.chips && step.chips.length > 0 && (
                <View style={styles.chips}>
                  {step.chips.map((ch) => {
                    const cc = tabColor(ch.kind, 'light');
                    return (
                      <View key={ch.label} style={[styles.chip, { backgroundColor: withAlpha(cc, 0.12) }]}>
                        <Text style={[styles.chipText, { color: cc }]}>{ch.label}</Text>
                      </View>
                    );
                  })}
                </View>
              )}
              <View style={styles.foot}>
                <View style={styles.dots}>
                  {steps.map((s, i) => (
                    <View key={s.key} style={[styles.dot, { backgroundColor: i === at ? '#6b5bd6' : '#d5d0f2' }]} />
                  ))}
                </View>
                <View style={{ flex: 1 }} />
                {!last && (
                  <Pressable onPress={onSkip} hitSlop={10} accessibilityRole="button" accessibilityLabel="Skip the tour">
                    <Text style={styles.skip}>Skip</Text>
                  </Pressable>
                )}
                <Pressable onPress={onNext} style={({ pressed }) => [styles.next, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                  <Text style={styles.nextText}>{last ? 'Got it' : 'Next'}</Text>
                </Pressable>
              </View>
            </View>
          </View>
          <View style={[styles.arrow, { left: arrowX - 14 }]} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { position: 'absolute', backgroundColor: DIM },
  ring: { position: 'absolute', borderRadius: 16, borderWidth: 3, shadowOpacity: 0.9, shadowRadius: 12, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  wrap: { position: 'absolute', left: 14, right: 14 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  hound: { width: 72, height: 72, marginBottom: -6 },
  tip: { flex: 1, backgroundColor: '#ffffff', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, gap: 5 },
  badge: { fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: '#6b5bd6', fontFamily: font.headingSemibold },
  title: { fontSize: 17.5, lineHeight: 22, fontFamily: font.headingSemibold },
  text: { color: '#3c3a52', fontSize: 14.5, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 3 },
  chip: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  chipText: { fontSize: 12, fontFamily: font.headingSemibold },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 6 },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  skip: { color: '#8a88a0', fontSize: 14, fontFamily: font.heading },
  next: { backgroundColor: '#6b5bd6', borderRadius: 999, paddingHorizontal: 18, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  nextText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 14.5 },
  arrow: {
    position: 'absolute',
    bottom: -13,
    width: 0,
    height: 0,
    borderLeftWidth: 11,
    borderRightWidth: 11,
    borderTopWidth: 14,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#ffffff',
    marginLeft: 0,
  },
});
