import React, { type Ref } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Text } from '../components/Text';
import { color as C, font, withAlpha } from '../theme/tokens';
import { CARD_HEIGHT, CARD_WIDTH } from './shareImage';
import type { WorkCard, WorkKind } from '../move/todaysWork';

// Today's work as a picture (B, "Runs first", of TW A-C; Steve, Jan 2027): the
// runs as big tiles with their time and pace, the walks and the cooldown as thin
// lines between them. Stats only, like every share card's first picture: no
// hound, no QR code, no link; always the dark look, 360×640.

const LAV = '#b3a9f3';
const TONE: Record<WorkKind, string> = { run: '#ff8a3d', walk: '#5ee0a0', hike: '#ffc65c', ride: '#6fc3ff', other: '#c9a2ff' };

// Under a tile's pace: a run's race ("5K run"), else its distance.
function subOf(r: WorkCard['rows'][number]): string | null {
  if (r.kind === 'run' && r.label !== 'Run') return r.label;
  return r.dist;
}

export function WorkShareCard({ card, cardRef }: { card: WorkCard; cardRef?: Ref<View> }) {
  const tiles = card.rows.filter((r) => r.tile).length;
  const lines = card.rows.length - tiles;
  // Shrink the tiles on a long day so it all fits the story.
  const compact = tiles > 4 || tiles * 74 + lines * 26 > 400;
  return (
    <View ref={cardRef} collapsable={false} style={styles.card}>
      <Svg style={StyleSheet.absoluteFill} width={CARD_WIDTH} height={CARD_HEIGHT}>
        <Defs>
          <LinearGradient id="work" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#2c3560" />
            <Stop offset="0.6" stopColor="#161826" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#work)" />
      </Svg>
      <Text style={styles.kicker} numberOfLines={1}>
        {card.day.toUpperCase()} · TODAY'S WORK
      </Text>
      <Text style={styles.big} numberOfLines={1} adjustsFontSizeToFit>
        {card.big.v}
        {card.big.u ? <Text style={styles.bigU}> {card.big.u}</Text> : null}
      </Text>
      <View style={styles.stats}>
        {card.stats.map((s) => (
          <View key={s.l}>
            <Text style={styles.statV} numberOfLines={1}>
              {s.v}
            </Text>
            <Text style={styles.statL} numberOfLines={1}>
              {s.l}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.rows}>
        {card.rows.map((r) =>
          r.tile ? (
            <View
              key={r.id}
              style={[styles.tile, compact && styles.tileCompact, { borderColor: withAlpha(TONE[r.kind], 0.55), backgroundColor: withAlpha(TONE[r.kind], 0.14) }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.tileKick, { color: TONE[r.kind] }]} numberOfLines={1}>
                  {r.kicker}
                </Text>
                <Text style={[styles.tileTime, compact && { fontSize: 24, lineHeight: 28 }]} numberOfLines={1}>
                  {r.time}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                {r.side ? (
                  <Text style={[styles.tileSide, compact && { fontSize: 16 }]} numberOfLines={1}>
                    {r.side}
                  </Text>
                ) : null}
                {subOf(r) ? <Text style={styles.tileSub}>{subOf(r)}</Text> : null}
              </View>
            </View>
          ) : (
            <View key={r.id} style={styles.line}>
              <View style={[styles.bar, { backgroundColor: TONE[r.kind] }]} />
              <Text style={[styles.lineText, { color: TONE[r.kind] }]} numberOfLines={1}>
                {[r.label, r.time, r.dist].filter(Boolean).join(' · ')}
              </Text>
            </View>
          ),
        )}
      </View>
      <View style={styles.brand}>
        <Image source={require('../../assets/icon.png')} style={styles.logo} />
        <Text style={styles.brandText}>Hound: Fitness with Friends</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: CARD_WIDTH, height: CARD_HEIGHT, paddingHorizontal: 22, paddingTop: 30, paddingBottom: 22, overflow: 'hidden', backgroundColor: C.bg },
  kicker: { fontFamily: font.heading, fontSize: 11.5, letterSpacing: 1.4, color: LAV },
  big: { fontFamily: font.headingSemibold, fontSize: 64, lineHeight: 72, color: C.text, marginTop: 10 },
  bigU: { fontFamily: font.heading, fontSize: 24, color: LAV },
  stats: { flexDirection: 'row', gap: 18, marginTop: 4, marginBottom: 16 },
  statV: { fontFamily: font.headingSemibold, fontSize: 20, color: C.text },
  statL: { fontFamily: font.body, fontSize: 12, color: withAlpha(C.text, 0.65) },
  rows: { flex: 1, gap: 4 },
  tile: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9 },
  tileCompact: { paddingVertical: 5 },
  tileKick: { fontFamily: font.heading, fontSize: 11.5, letterSpacing: 0.8 },
  tileTime: { fontFamily: font.headingSemibold, fontSize: 32, lineHeight: 38, color: C.text },
  tileSide: { fontFamily: font.headingSemibold, fontSize: 19, color: C.text },
  tileSub: { fontFamily: font.body, fontSize: 12.5, color: withAlpha(C.text, 0.75) },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingVertical: 2 },
  bar: { width: 2, height: 16, borderRadius: 1 },
  lineText: { fontFamily: font.headingSemibold, fontSize: 12.5, flex: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  logo: { width: 22, height: 22, borderRadius: 6 },
  brandText: { fontFamily: font.headingSemibold, fontSize: 13, color: LAV },
});
