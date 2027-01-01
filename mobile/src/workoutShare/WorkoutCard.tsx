import React from 'react';
import { Image, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Text } from '../components/Text';
import { font } from '../theme/tokens';
import { HoundMark } from '../brand/HoundMark';
import { namedMetric, type MetricKey, type MetricValue } from './metrics';
import type { SharePicture, ShareSize } from './workoutShareApi';
import type { Sky } from './weather';

// The workout share card (Steve, Dec 2026; WS1-WS6 on the design canvas): your
// hound on a track (or your route) in the run's own sky, the distance big, four
// numbers you picked, and only "Hound: Fitness with Friends" (Steve: "should
// not have the QR codes or app store links"). Photo puts your own picture
// behind it with your hound in the corner; Sticker is see-through, to paste
// over a photo or video in a story. Laid out at 360 wide and saved at 3x.

export const CARD_W = 360;
export const SIZE_H: Record<ShareSize, number> = { story: 640, post: 450, square: 360 };

const BG: Record<Sky, [string, string]> = {
  dawn: ['#2c3560', '#161826'],
  day: ['#2a4f7c', '#161826'],
  night: ['#0d0f1e', '#161826'],
};
const LAV = '#b3a9f3';

export interface WorkoutCardProps {
  cardRef?: React.RefObject<View | null>;
  size: ShareSize;
  picture: SharePicture;
  sky: Sky;
  title: string;
  dateText: string;
  distance: { v: string; u: string } | null;
  metrics: { key: MetricKey; value: MetricValue }[];
  // The 3D (or 2D) picture: the track or route still, the sticker's track, or
  // your hound alone for a photo's corner.
  art: React.ReactNode;
  // Your own photo, behind everything (Photo).
  photoUri?: string | null;
}

function Shade({ w, h, from, to, id }: { w: number; h: number; from: number; to: number; id: string }) {
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#0b0c16" stopOpacity={from} />
          <Stop offset="0.45" stopColor="#0b0c16" stopOpacity={0} />
          <Stop offset="0.55" stopColor="#0b0c16" stopOpacity={0} />
          <Stop offset="1" stopColor="#0b0c16" stopOpacity={to} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={w} height={h} fill={`url(#${id})`} />
    </Svg>
  );
}

export function WorkoutCard(p: WorkoutCardProps) {
  const h = SIZE_H[p.size];
  const clear = p.picture === 'sticker' || p.picture === 'numbers';
  const photo = p.picture === 'photo';
  // Text shadows only over a photo: on the see-through sticker iOS saves each
  // shadow as a faint box (Steve's screenshot, Dec 2026).
  const shadow = photo ? styles.shadow : null;
  const square = p.size === 'square';
  // The picture's share of the card: most of a story, less of a post.
  const artH = p.size === 'story' ? 330 : p.size === 'post' ? 200 : 150;
  const root: ViewStyle = {
    width: CARD_W,
    height: h,
    backgroundColor: clear ? 'transparent' : BG[p.sky][1],
    overflow: 'hidden',
  };

  const brand = (
    <View style={styles.brand}>
      <HoundMark size={22} color={LAV} />
      <Text style={[styles.brandText, shadow]}>Hound: Fitness with Friends</Text>
    </View>
  );

  const stats = (
    <View style={[styles.stats, square && styles.statsRow]}>
      {p.metrics.map((m) => (
        <View key={m.key} style={[styles.stat, square ? styles.statQuarter : styles.statHalf]}>
          <Text style={[styles.statV, square && { fontSize: 20 }, shadow]} numberOfLines={1} adjustsFontSizeToFit>
            {m.value.v}
          </Text>
          <Text style={[styles.statL, shadow]} numberOfLines={1}>
            {m.value.l}
          </Text>
        </View>
      ))}
    </View>
  );

  const headline = (
    <View style={{ gap: 2 }}>
      <Text style={[styles.kicker, shadow]} numberOfLines={1}>
        {p.title.toUpperCase()} · {p.dateText}
      </Text>
      {p.distance ? (
        <Text style={[styles.big, square && { fontSize: 46 }, shadow]} numberOfLines={1}>
          {p.distance.v}
          <Text style={[styles.bigU, shadow]}> {p.distance.u}</Text>
        </Text>
      ) : null}
    </View>
  );

  // Stats (Jan 2027; Steve: "the details of the activity, without a picture of
  // the Yard or Hound"): the numbers big, the name at the foot.
  if (p.picture === 'stats') {
    return (
      <View ref={p.cardRef} collapsable={false} style={root}>
        <Svg width={CARD_W} height={h} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="wsStats" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={BG[p.sky][0]} />
              <Stop offset="0.6" stopColor={BG[p.sky][1]} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={CARD_W} height={h} fill="url(#wsStats)" />
        </Svg>
        <View style={[styles.pad, { flex: 1, paddingTop: square ? 22 : 32, paddingBottom: square ? 18 : 26 }]}>
          <Text style={styles.kicker} numberOfLines={1}>
            {p.title.toUpperCase()} · {p.dateText}
          </Text>
          <View style={{ flex: 1, justifyContent: 'center', gap: square ? 12 : 22 }}>
            {p.distance ? (
              <Text style={[styles.big, { fontSize: square ? 64 : p.size === 'post' ? 76 : 92, lineHeight: square ? 68 : p.size === 'post' ? 80 : 98 }]} numberOfLines={1} adjustsFontSizeToFit>
                {p.distance.v}
                <Text style={[styles.bigU, { color: LAV }]}> {p.distance.u}</Text>
              </Text>
            ) : null}
            <View style={styles.stats}>
              {p.metrics.map((m) => {
                const x = namedMetric(m.key, m.value);
                return (
                  <View key={m.key} style={[styles.stat, styles.statHalf, { gap: 2 }]}>
                    <Text style={styles.statL} numberOfLines={1}>
                      {x.l}
                    </Text>
                    <Text style={[styles.statV, { fontSize: square ? 24 : 30 }]} numberOfLines={1} adjustsFontSizeToFit>
                      {x.v}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
          {brand}
        </View>
      </View>
    );
  }

  // The numbers alone, see-through, like a running app's sticker.
  if (p.picture === 'numbers') {
    return (
      <View ref={p.cardRef} collapsable={false} style={root}>
        <View style={[styles.pad, { flex: 1, justifyContent: 'flex-end', gap: 6 }]}>
          {brand}
          <Text style={[styles.kicker, { color: '#ffffff', marginTop: 4 }]} numberOfLines={1}>
            {p.title.toUpperCase()} · {p.dateText}
          </Text>
          {[...(p.distance ? [{ k: 'distance', l: 'Distance', v: `${p.distance.v} ${p.distance.u}` }] : []), ...p.metrics.map((m) => ({ k: m.key, ...namedMetric(m.key, m.value) }))].map((x) => (
            <View key={x.k} style={styles.listRow}>
              <Text style={styles.listL}>{x.l}</Text>
              <Text style={styles.listV} numberOfLines={1}>
                {x.v}
              </Text>
            </View>
          ))}
        </View>
      </View>
    );
  }

  if (photo) {
    return (
      <View ref={p.cardRef} collapsable={false} style={root}>
        {p.photoUri ? <Image source={{ uri: p.photoUri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
        <Shade w={CARD_W} h={h} from={0.55} to={0.85} id="wsShade" />
        <View style={[styles.pad, { flex: 1, justifyContent: 'space-between' }]}>
          {brand}
          <View style={{ gap: 12 }}>
            <View style={styles.photoRow}>
              <View style={{ flex: 1 }}>{headline}</View>
              {p.art ? <View style={styles.cornerHound}>{p.art}</View> : null}
            </View>
            {stats}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View ref={p.cardRef} collapsable={false} style={root}>
      {!clear ? (
        <Svg width={CARD_W} height={h} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="wsBg" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={BG[p.sky][0]} />
              <Stop offset="1" stopColor={BG[p.sky][1]} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={CARD_W} height={h} fill="url(#wsBg)" />
        </Svg>
      ) : null}
      <View style={[styles.pad, { paddingBottom: 6 }]}>{brand}</View>
      <View style={{ height: artH, width: CARD_W, alignItems: 'center', justifyContent: 'center' }}>{p.art}</View>
      <View style={[styles.pad, { flex: 1, justifyContent: 'flex-end', gap: 14 }]}>
        {headline}
        {stats}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 22, paddingVertical: 20 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandText: { fontFamily: font.headingSemibold, fontSize: 14, color: '#ffffff', letterSpacing: 0.2 },
  kicker: { fontFamily: font.headingSemibold, fontSize: 12, color: LAV, letterSpacing: 1.4 },
  big: { fontFamily: font.headingSemibold, fontSize: 58, color: '#ffffff', letterSpacing: -1.5 },
  bigU: { fontFamily: font.heading, fontSize: 24, color: 'rgba(255,255,255,0.75)', letterSpacing: 0 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  statsRow: { flexWrap: 'nowrap' },
  stat: { gap: 1 },
  statHalf: { width: '50%' },
  statQuarter: { width: '25%' },
  statV: { fontFamily: font.headingSemibold, fontSize: 24, color: '#ffffff' },
  statL: { fontFamily: font.body, fontSize: 12, color: 'rgba(255,255,255,0.7)' },
  shadow: { textShadowColor: 'rgba(0,0,0,0.65)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  photoRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.45)',
  },
  listL: { fontFamily: font.body, fontSize: 15, color: '#ffffff' },
  listV: { fontFamily: font.headingSemibold, fontSize: 15, color: '#ffffff' },
  cornerHound: { width: 110, height: 110, alignItems: 'center', justifyContent: 'flex-end' },
});
