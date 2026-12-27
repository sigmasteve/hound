import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
import { SectionHead, SectionLabel, sectionCard } from './sections';
import { useDailyPlayBones, waitingBones } from './dailyPlayBones';

// The Kennel and Fetch Trail, two tiles side by side right under Your day
// (Steve, Dec 2026: "Fetch Trail should be it's own type of tile, ideally
// speaking sitting next to the Kennel Card ... it's pretty popular, so I
// want to make it more prominent"; option D of the mock-up,
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). Each has a picture across
// its top: your hound in its yard, and your hound on the trail with a Run
// badge; under it a name and one line. Only where Fetch Trail is open (a
// 1.3.0 build and Admin's switch); otherwise Today keeps the hound strip
// (HoundStrip) at the bottom, as before.
//
// With Bone Pile open (0390), the row is "Your hound": the Kennel, Fetch
// Trail and Bone Pile three across, each a third of the row so all three show,
// in a row that scrolls so a game your hound gets later has a place (Steve,
// Dec 2026: "Build three across ... use option C, the 3 should still show up,
// but scrolling will be possible").
//
// Pup Up (0449) is the fourth, where it's open to this person: the row keeps
// three a screen and the fourth scrolls in, its edge peeking.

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

// "+25" on a game's picture while the day's Bones for playing it wait.
function BonesWaiting({ bones }: { bones: number }) {
  return (
    <View style={pill.wrap}>
      <Text style={pill.text}>+{bones} Bones</Text>
    </View>
  );
}
const pill = StyleSheet.create({
  wrap: { position: 'absolute', left: 6, top: 6, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: '#e0b84f' },
  text: { fontSize: 11, fontFamily: font.heading, color: '#1b1d29' },
});

export function KennelTrailPair({
  kennel,
  profile,
  st,
  onKennel,
  onTrail,
  bone,
  pup,
  open = true,
  onToggle,
}: {
  kennel: Kennel;
  profile: HoundProfile | null;
  st: FetchState;
  onKennel: () => void;
  onTrail: () => void;
  // Bone Pile's tile: its line ("2nd of 12 today") and where a tap goes.
  bone?: { line: string; onOpen: () => void } | null;
  // Pup Up's tile, the same way (0449).
  pup?: { line: string; onOpen: () => void } | null;
  // Opened and closed by its label on Today (sectionOpen.ts); without
  // onToggle it's always open.
  open?: boolean;
  onToggle?: () => void;
}) {
  const { colors, mode } = useTheme();
  // Your hound's gold (sections.tsx): every tile washed and edged in it.
  const houndTint = sectionCard('hound', colors, mode);
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const rank = rankForLevel(levelProgressForXp(kennel.xpTotal).level);
  const moon = useMyMoonLook();
  // 0414: the day's Bones for a first run or pile, until collected.
  const [daily] = useDailyPlayBones();
  const trailBones = waitingBones(daily, 'fetch');
  const pileBones = waitingBones(daily, 'bone');
  const pupBones = waitingBones(daily, 'pup');
  const age = daysOld(profile?.bornOn ?? null);
  const birthday = !!profile?.isBirthday;
  const line = birthday ? 'It’s their birthday!' : age !== null && age < 3 ? `Meet ${kennel.name}` : `${kennel.name} ${MOOD[kennel.mood]}`;
  const trailLine = trailTileLine(st);
  const [rowW, setRowW] = useState(0);
  const three = !!bone || !!pup;
  // Three across: each tile a third of the row (two gaps of 8).
  const tileW = three && rowW > 0 ? Math.floor((rowW - 16) / 3) : undefined;
  const tileStyle = three ? [styles.tile, houndTint, { flex: undefined, width: tileW ?? 110 }] : [styles.tile, houndTint];

  const tiles = (
    <>
      <Pressable
        onPress={onKennel}
        style={({ pressed }) => [tileStyle, birthday && styles.party, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={`Kennel. ${line}`}
      >
        <View style={[styles.pic, { backgroundColor: '#3b4a6b' }]} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 170 58" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
            <Rect y={42} width={170} height={16} fill="#4e7d45" />
            {/* A third of the row shows only the middle ~110 of 170: the
                doghouse moves in so it stays whole. */}
            <G transform={three ? 'translate(-34 0)' : 'translate(0 0)'}>
              <Polygon points="118,22 144,8 170,22" fill="#b5523b" />
              <Rect x={121} y={22} width={46} height={24} fill="#d8b98a" />
              <Rect x={138} y={30} width={12} height={16} rx={6} fill="#2b211c" />
            </G>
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
        style={({ pressed }) => [tileStyle, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={`Fetch Trail. ${trailLine}.${trailBones > 0 ? ` ${trailBones} Bones for today's first run.` : ''} Take ${kennel.name} for a run`}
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
            <G transform={three ? 'translate(-30 0)' : 'translate(0 0)'}>
              <Rect x={128} y={6} width={36} height={16} rx={8} fill="#12261a" />
              <SvgText x={146} y={17.5} fontSize={9.5} fontWeight="800" fill="#7fd39b" textAnchor="middle">
                RUN
              </SvgText>
            </G>
          </Svg>
          {trailBones > 0 && <BonesWaiting bones={trailBones} />}
        </View>
        <View style={styles.body}>
          <Text style={styles.name}>Fetch Trail</Text>
          <Text style={styles.line} numberOfLines={1}>
            {trailLine}
          </Text>
        </View>
      </Pressable>

      {bone && (
        <Pressable
          onPress={bone.onOpen}
          style={({ pressed }) => [tileStyle, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityLabel={`Bone Pile. ${bone.line}${pileBones > 0 ? `. ${pileBones} Bones for today's first pile` : ''}`}
        >
          <View style={styles.pic} pointerEvents="none">
            <BonePileArt />
            {pileBones > 0 && <BonesWaiting bones={pileBones} />}
          </View>
          <View style={styles.body}>
            <Text style={styles.name} numberOfLines={1}>
              Bone Pile
            </Text>
            <Text style={styles.line} numberOfLines={1}>
              {bone.line}
            </Text>
          </View>
        </Pressable>
      )}

      {pup && (
        <Pressable
          onPress={pup.onOpen}
          style={({ pressed }) => [tileStyle, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityLabel={`Pup Up. ${pup.line}${pupBones > 0 ? `. ${pupBones} Bones for today's first try` : ''}`}
        >
          <View style={styles.pic} pointerEvents="none">
            <PupUpArt />
            {pupBones > 0 && <BonesWaiting bones={pupBones} />}
          </View>
          <View style={styles.body}>
            <Text style={styles.name} numberOfLines={1}>
              Pup Up
            </Text>
            <Text style={styles.line} numberOfLines={1}>
              {pup.line}
            </Text>
          </View>
        </Pressable>
      )}
    </>
  );

  const label = onToggle ? (
    <SectionHead kind="hound" text="Your hound" open={open} onToggle={onToggle} summary={line} />
  ) : (
    <SectionLabel kind="hound" text="Your hound" />
  );
  // Closed: the label and your hound's line, a slim bar in its gold.
  if (onToggle && !open) return <View style={[styles.slim, houndTint]}>{label}</View>;
  if (!three)
    return (
      <View style={{ gap: 6 }}>
        {label}
        <View style={styles.row}>{tiles}</View>
      </View>
    );
  return (
    <View style={{ gap: 6 }} onLayout={(e) => setRowW(Math.floor(e.nativeEvent.layout.width))}>
      {label}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {tiles}
      </ScrollView>
    </View>
  );
}

// Bone Pile's picture: a little stack of tiles on the felt.
function BonePileArt() {
  const tile = (x: number, y: number, face: string, k: number) => (
    <G key={k}>
      <Rect x={x + 1.5} y={y + 2} width={16} height={20} rx={3} fill="#b9893f" />
      <Rect x={x} y={y} width={16} height={20} rx={3} fill="#fbf5e8" stroke="#d8c9a6" strokeWidth={0.6} />
      <Circle cx={x + 8} cy={y + 10} r={4} fill={face} />
    </G>
  );
  const faces = ['#c98a3a', '#6b5fd6', '#2fa36b', '#d1423a', '#e0559a', '#1f7fb8', '#e0a92e'];
  const spots: [number, number][] = [
    [46, 30], [63, 30], [80, 30], [97, 30], [114, 30],
    [54, 14], [71, 14], [88, 14], [105, 14],
    [66, 0], [83, 0],
  ];
  return (
    <Svg width="100%" height="100%" viewBox="0 0 170 58" preserveAspectRatio="xMidYMid slice">
      <Rect width={170} height={58} fill="#1d4d3d" />
      {spots.map(([x, y], i) => tile(x - 6, y + 4, faces[i % faces.length], i))}
    </Svg>
  );
}

// Pup Up's picture: a corner of the 4x4 yard, a few toys on the grass.
function PupUpArt() {
  const cells: [number, number, string][] = [
    [52, 4, '#f1d9a8'], [74, 4, '#e8a85a'], [96, 4, '#fbf5e8'], [118, 4, '#d1423a'],
    [52, 26, '#7fbf6a'], [74, 26, '#e0a92e'], [96, 26, '#6b5fd6'], [118, 26, '#2fa36b'],
  ];
  return (
    <Svg width="100%" height="100%" viewBox="0 0 170 58" preserveAspectRatio="xMidYMid slice">
      <Rect width={170} height={58} fill="#5a8f4e" />
      <Rect x={48} y={0} width={94} height={58} rx={6} fill="#4a7a40" />
      {cells.map(([x, y, c], i) => (
        <G key={i}>
          <Rect x={x} y={y} width={20} height={20} rx={4} fill={c} />
          {i === 5 && <Circle cx={x + 10} cy={y + 10} r={5} fill="#fff6d8" />}
        </G>
      ))}
    </Svg>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', gap: 10 },
    tile: { flex: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.surface },
    slim: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12 },
    party: { borderWidth: 1.5, borderColor: '#e0a94f' },
    pic: { height: 58, overflow: 'hidden' },
    hound: { position: 'absolute', left: 0, right: 0, top: 2, alignItems: 'center' },
    body: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10, gap: 2 },
    name: { fontSize: 14.5, fontFamily: font.heading, color: colors.text },
    line: { fontSize: 12, color: withAlpha(colors.text, 0.65) },
  });
}
