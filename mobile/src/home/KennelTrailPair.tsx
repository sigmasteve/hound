import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { HoundArt } from '../kennel/HoundArt';
import { useMyMoonLook } from '../kennel/moonApi';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';
import type { Kennel } from '../kennel/kennelApi';
import type { HoundProfile } from '../growth/growth';
import type { FetchState } from '../fetchTrail/fetchApi';
import { daysOld } from './HoundStrip';

// The Kennel and Fetch Trail, two tiles side by side right under Your day
// (Steve, Dec 2026: "Fetch Trail should be it's own type of tile, ideally
// speaking sitting next to the Kennel Card ... it's pretty popular, so I
// want to make it more prominent"; option D of the mock-up,
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). Each has a picture across
// its top: your hound in its yard, and your hound on the trail with a Run
// badge; under it a name and one line. Only where Fetch Trail is open (a
// 1.3.0 build and Admin's switch); otherwise Today keeps the hound strip
// (HoundStrip) at the bottom, as before.

const MOOD: Record<Kennel['mood'], string> = {
  happy: 'is happy',
  okay: 'is doing okay',
  hungry: 'is hungry',
  sleepy: 'is sleepy',
};

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

// The trail tile's line: short enough for half a phone.
export function trailTileLine(st: FetchState): string {
  if (st.myPlace != null) return `${ordinal(st.myPlace)} of ${st.runners} today`;
  if (st.runners > 0) return `${st.runners} ran today`;
  return 'Be the first today';
}

export function KennelTrailPair({
  kennel,
  profile,
  st,
  onKennel,
  onTrail,
}: {
  kennel: Kennel;
  profile: HoundProfile | null;
  st: FetchState;
  onKennel: () => void;
  onTrail: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const rank = rankForLevel(levelProgressForXp(kennel.xpTotal).level);
  const moon = useMyMoonLook();
  const age = daysOld(profile?.bornOn ?? null);
  const birthday = !!profile?.isBirthday;
  const line = birthday ? 'It’s their birthday!' : age !== null && age < 3 ? `Meet ${kennel.name}` : `${kennel.name} ${MOOD[kennel.mood]}`;
  const trailLine = trailTileLine(st);

  return (
    <View style={styles.row}>
      <Pressable
        onPress={onKennel}
        style={({ pressed }) => [styles.tile, birthday && styles.party, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={`Kennel. ${line}`}
      >
        <View style={[styles.pic, { backgroundColor: '#3b4a6b' }]} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 170 58" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
            <Rect y={42} width={170} height={16} fill="#4e7d45" />
            <Polygon points="118,22 144,8 170,22" fill="#b5523b" />
            <Rect x={121} y={22} width={46} height={24} fill="#d8b98a" />
            <Rect x={138} y={30} width={12} height={16} rx={6} fill="#2b211c" />
          </Svg>
          <View style={styles.hound}>
            <HoundArt
              rank={rank.id}
              mood={kennel.mood}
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
              size={58}
              animate={false}
            />
          </View>
        </View>
        <View style={styles.body}>
          <Text style={styles.name}>Kennel</Text>
          <Text style={styles.line} numberOfLines={1}>
            {line}
          </Text>
        </View>
      </Pressable>

      <Pressable
        onPress={onTrail}
        style={({ pressed }) => [styles.tile, styles.trail, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={`Fetch Trail. ${trailLine}. Take ${kennel.name} for a run`}
      >
        <View style={styles.pic} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 170 58" preserveAspectRatio="xMidYMid slice">
            <Rect width={170} height={58} fill="#7cb7e8" />
            <Polygon points="65,18 105,18 170,58 0,58" fill="#a3743f" />
            <Line x1={78} y1={18} x2={52} y2={58} stroke="#c49a63" strokeWidth={1.5} />
            <Line x1={92} y1={18} x2={118} y2={58} stroke="#c49a63" strokeWidth={1.5} />
            <Polygon points="0,18 65,18 0,58" fill="#4e9a4f" />
            <Polygon points="105,18 170,18 170,58" fill="#4e9a4f" />
            <Rect x={77} y={26} width={16} height={5} rx={2.5} fill="#efe9dc" stroke="#3a2a1a" strokeWidth={1} />
            <Ellipse cx={85} cy={49} rx={9} ry={6} fill="#c98a4a" />
            <Circle cx={85} cy={42} r={4.5} fill="#c98a4a" />
            <G fill="#ffd24a">
              <Rect x={112} y={31} width={9} height={3} rx={1.5} />
              <Circle cx={112} cy={31} r={2} />
              <Circle cx={112} cy={34} r={2} />
              <Circle cx={121} cy={31} r={2} />
              <Circle cx={121} cy={34} r={2} />
            </G>
            <Rect x={128} y={6} width={36} height={16} rx={8} fill="#12261a" />
            <SvgText x={146} y={17.5} fontSize={9.5} fontWeight="800" fill="#7fd39b" textAnchor="middle">
              RUN
            </SvgText>
          </Svg>
        </View>
        <View style={styles.body}>
          <Text style={[styles.name, { color: '#f2f1f8' }]}>Fetch Trail</Text>
          <Text style={[styles.line, { color: '#c8ecd3' }]} numberOfLines={1}>
            {trailLine}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', gap: 10 },
    tile: { flex: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.surface },
    party: { borderWidth: 1.5, borderColor: '#e0a94f' },
    trail: { backgroundColor: '#1f3a2c', borderWidth: 1.5, borderColor: '#3f7a55' },
    pic: { height: 58, overflow: 'hidden' },
    hound: { position: 'absolute', left: 0, right: 0, top: 2, alignItems: 'center' },
    body: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10, gap: 2 },
    name: { fontSize: 14.5, fontFamily: font.heading, color: colors.text },
    line: { fontSize: 12, color: withAlpha(colors.text, 0.65) },
  });
}
