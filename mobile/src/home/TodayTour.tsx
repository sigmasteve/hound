import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { font } from '../theme/tokens';
import { HoundArt } from '../kennel/HoundArt';
import type { Kennel } from '../kennel/kennelApi';

// Today's tour for a new account (0349; Steve, Dec 2026: "New users should
// be able to get in and then be guided"; mock-up
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, the new-user row): once, after
// the welcome wizard, your hound shows you three parts of Today, one at a
// time, the rest dimmed: Your day, Your games, and itself (the Kennel and
// Fetch Trail). Next, Skip on every step, Got it on the last.
//
// It sits inside Today's scroll, over its content, so the parts it points
// at are measured in the scroll's own numbers (`TourRect`).

export interface TourRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface TourStep {
  key: string;
  text: string;
}

const DIM = 'rgba(8,8,16,0.78)';
const TIP_H = 150;

export function TodayTour({
  steps,
  at,
  rect,
  contentW,
  contentH,
  kennel,
  onNext,
  onSkip,
  badge,
}: {
  steps: TourStep[];
  at: number;
  rect: TourRect;
  contentW: number;
  contentH: number;
  kennel: Kennel | null;
  onNext: () => void;
  onSkip: () => void;
  // What's new on Today (0356): "New on Today" over the words.
  badge?: string;
}) {
  const step = steps[at];
  const last = at >= steps.length - 1;
  const pad = 6;
  const r = { x: rect.x - pad, y: rect.y - pad, w: rect.w + pad * 2, h: rect.h + pad * 2 };
  // The tip goes under the part it points at, or over it when that's
  // near the bottom.
  const below = r.y + r.h + TIP_H + 20 < contentH;
  const tipTop = below ? r.y + r.h + 10 : Math.max(0, r.y - TIP_H - 10);
  return (
    // Covers Today while it shows, so nothing under it is tapped by mistake.
    <View style={[StyleSheet.absoluteFill, { height: contentH }]} onStartShouldSetResponder={() => true}>
      <View style={[styles.dim, { left: 0, top: 0, width: contentW, height: Math.max(0, r.y) }]} />
      <View style={[styles.dim, { left: 0, top: r.y + r.h, width: contentW, height: Math.max(0, contentH - r.y - r.h) }]} />
      <View style={[styles.dim, { left: 0, top: r.y, width: Math.max(0, r.x), height: r.h }]} />
      <View style={[styles.dim, { left: r.x + r.w, top: r.y, width: Math.max(0, contentW - r.x - r.w), height: r.h }]} />
      <View pointerEvents="none" style={[styles.ring, { left: r.x, top: r.y, width: r.w, height: r.h }]} />
      <View style={[styles.tipRow, { top: tipTop }]}>
        <View style={styles.hound}>
          {kennel ? (
            <HoundArt
              rank="pup"
              mood="happy"
              size={72}
              animate={false}
              variant="avatar"
              coatId={kennel.coatId}
              ears={kennel.ears}
              markings={kennel.markings}
              headId={kennel.headId}
              faceId={kennel.faceId}
              breedId={kennel.breedId}
            />
          ) : (
            <HoundArt rank="pup" mood="happy" size={72} animate={false} variant="avatar" />
          )}
        </View>
        <View style={styles.tip} accessibilityLiveRegion="polite">
          {badge ? <Text style={styles.badge}>{badge}</Text> : null}
          <Text style={styles.tipText}>{step.text}</Text>
          <View style={styles.tipFoot}>
            <Pressable onPress={onSkip} hitSlop={10} accessibilityRole="button" accessibilityLabel="Skip the tour">
              <Text style={styles.skip}>Skip</Text>
            </Pressable>
            <Text style={styles.count}>
              {at + 1} of {steps.length}
            </Text>
            <View style={{ flex: 1 }} />
            <Pressable onPress={onNext} style={({ pressed }) => [styles.next, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <Text style={styles.nextText}>{last ? 'Got it' : 'Next'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { position: 'absolute', backgroundColor: DIM },
  ring: { position: 'absolute', borderRadius: 24, borderWidth: 3, borderColor: '#ffd166' },
  tipRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  hound: { width: 72, height: 72 },
  tip: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 20,
    borderBottomLeftRadius: 6,
    borderWidth: 2.5,
    borderColor: '#ffd166',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  badge: { alignSelf: 'flex-start', marginBottom: -4, fontSize: 11.5, letterSpacing: 0.6, textTransform: 'uppercase', color: '#6b5bd6', fontFamily: font.headingSemibold },
  tipText: { color: '#221a12', fontSize: 16.5, lineHeight: 21, fontFamily: font.headingSemibold },
  tipFoot: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  skip: { color: '#6b6258', fontSize: 14, textDecorationLine: 'underline' },
  count: { color: '#8a7f70', fontSize: 12.5 },
  next: { backgroundColor: '#6b5bd6', borderRadius: 11, paddingHorizontal: 16, minHeight: 38, alignItems: 'center', justifyContent: 'center' },
  nextText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15 },
});
