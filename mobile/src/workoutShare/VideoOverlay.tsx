import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Text } from '../components/Text';
import { font } from '../theme/tokens';
import { HoundMark } from '../brand/HoundMark';
import { CARD_W, SIZE_H } from './WorkoutCard';
import type { MetricKey, MetricValue } from './metrics';

// The two see-through layers drawn over every frame of the workout share
// video, laid out like the Story card (360 x 640) and saved at 720 x 1280:
// 'base' is always on (a shade at the top and bottom so the words read over
// any sky, and "Hound: Fitness with Friends"), 'end' fades in as the hound
// stops (the card's own words: the title and date, the distance, the four
// numbers picked). The counting numbers between them are drawn by the encoder
// (`countTexts`), where the end layer's distance will be. No text shadows: on
// a see-through capture they leave faint boxes.

export const OVERLAY_H = SIZE_H.story;
const LAV = '#b3a9f3';

export interface VideoOverlayProps {
  part: 'base' | 'end';
  viewRef: React.RefObject<View | null>;
  title: string;
  dateText: string;
  distance: { v: string; u: string } | null;
  metrics: { key: MetricKey; value: MetricValue }[];
}

export function VideoOverlay(p: VideoOverlayProps) {
  if (p.part === 'base') {
    return (
      <View ref={p.viewRef} collapsable={false} style={styles.root}>
        <Svg width={CARD_W} height={OVERLAY_H} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="wsvShade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#0b0c16" stopOpacity={0.6} />
              <Stop offset="0.16" stopColor="#0b0c16" stopOpacity={0} />
              <Stop offset="0.55" stopColor="#0b0c16" stopOpacity={0} />
              <Stop offset="1" stopColor="#0b0c16" stopOpacity={0.82} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={CARD_W} height={OVERLAY_H} fill="url(#wsvShade)" />
        </Svg>
        <View style={[styles.pad, styles.brand]}>
          <HoundMark size={22} color={LAV} />
          <Text style={styles.brandText}>Hound: Fitness with Friends</Text>
        </View>
      </View>
    );
  }
  return (
    <View ref={p.viewRef} collapsable={false} style={styles.root}>
      <View style={[styles.pad, { flex: 1, justifyContent: 'flex-end', gap: 14 }]}>
        <View style={{ gap: 2 }}>
          <Text style={styles.kicker} numberOfLines={1}>
            {p.title.toUpperCase()} · {p.dateText}
          </Text>
          {p.distance ? (
            <Text style={styles.big} numberOfLines={1}>
              {p.distance.v}
              <Text style={styles.bigU}> {p.distance.u}</Text>
            </Text>
          ) : null}
        </View>
        <View style={styles.stats}>
          {p.metrics.map((m) => (
            <View key={m.key} style={styles.stat}>
              <Text style={styles.statV} numberOfLines={1} adjustsFontSizeToFit>
                {m.value.v}
              </Text>
              <Text style={styles.statL} numberOfLines={1}>
                {m.value.l}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

// Where the end layer's words sit, in video pixels (2x the layout), for the
// counting numbers drawn in their place before it fades in.
// A row of numbers is about 59 points; fewer rows move the distance down.
export const COUNT_AT = { x: 44, label: 850, number: 972, clock: 1052, row: 118 };

const styles = StyleSheet.create({
  root: { width: CARD_W, height: OVERLAY_H, backgroundColor: 'transparent', overflow: 'hidden' },
  pad: { paddingHorizontal: 22, paddingVertical: 20 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandText: { fontFamily: font.headingSemibold, fontSize: 14, color: '#ffffff', letterSpacing: 0.2 },
  kicker: { fontFamily: font.headingSemibold, fontSize: 12, color: LAV, letterSpacing: 1.4 },
  big: { fontFamily: font.headingSemibold, fontSize: 58, color: '#ffffff', letterSpacing: -1.5 },
  bigU: { fontFamily: font.heading, fontSize: 24, color: 'rgba(255,255,255,0.75)', letterSpacing: 0 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  stat: { gap: 1, width: '50%' },
  statV: { fontFamily: font.headingSemibold, fontSize: 24, color: '#ffffff' },
  statL: { fontFamily: font.body, fontSize: 12, color: 'rgba(255,255,255,0.7)' },
});
