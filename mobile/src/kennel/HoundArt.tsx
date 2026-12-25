import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import type { Rank } from '../challenges/ranks';
import {
  breedCoatColors,
  breedForItem,
  kennelItemById,
  type CoatColors,
  type HoundBreed,
  type HoundEars,
  type HoundMarkings,
  type HoundTail,
  type KennelItem,
} from './kennelItems';

// The Kennel's hound, drawn in code (issue #344 tracks better art). A
// sitting hound facing you: how big it is comes from your rank, its face
// from its mood, its coat, ears, tail and markings from its look, and
// accessories layer on top. Happy hounds bounce; sleepy ones breathe
// slowly. With a breed on (0132_kennel_breeds.sql) it's a different dog,
// BreedBody below, with its own ears and tail; coats still apply.

export type HoundMood = 'happy' | 'okay' | 'sleepy' | 'hungry';

// A 'do from bath time (0178): styled after the bath, kept until the next
// long walk. 'messy' is towel-dried, before it's styled. A hat covers it.
export type Hairdo = 'fluffy' | 'curl' | 'spiky' | 'bow' | 'messy';
export const HAIRDOS: { id: Exclude<Hairdo, 'messy'>; name: string }[] = [
  { id: 'fluffy', name: 'Fluffy' },
  { id: 'curl', name: 'Curl' },
  { id: 'spiky', name: 'Spiky' },
  { id: 'bow', name: 'Bow' },
];

const NOSE = '#2b1d14';
// How a lying hound's body is squashed: wider and much lower.
const LIE_SX = 1.18;
const LIE_SY = 0.58;
const INK = '#2b1d14';

// Per rank: head radius, body size, ear length, and how big the whole
// hound is drawn (a pup is small and mostly head).
const STAGES: Record<Rank['id'], { headR: number; bodyRx: number; bodyRy: number; ear: number; scale: number }> = {
  pup: { headR: 46, bodyRx: 40, bodyRy: 40, ear: 40, scale: 0.78 },
  tracker: { headR: 45, bodyRx: 47, bodyRy: 48, ear: 48, scale: 0.88 },
  hunter: { headR: 44, bodyRx: 52, bodyRy: 54, ear: 56, scale: 0.95 },
  alpha: { headR: 44, bodyRx: 56, bodyRy: 58, ear: 60, scale: 1 },
  legend: { headR: 44, bodyRx: 56, bodyRy: 58, ear: 60, scale: 1 },
};

export function HoundArt({
  rank,
  mood,
  neckId,
  headId,
  faceId,
  coatId,
  breedId,
  bodyId,
  feetId,
  pose = 'sit',
  wave = false,
  ears = 'floppy',
  tail = 'wavy',
  markings = 'none',
  size = 160,
  animate = true,
  variant = 'full',
  mud = false,
  fresh = false,
  hairdo = null,
  moon,
}: {
  rank: Rank['id'];
  mood: HoundMood;
  neckId?: string | null;
  headId?: string | null;
  faceId?: string | null;
  coatId?: string | null;
  // A breed item; its own ears and tail replace the look's.
  breedId?: string | null;
  // Clothes (0156): an outfit and booties or shoes, drawn on any breed.
  bodyId?: string | null;
  feetId?: string | null;
  // 'lie': lying down, in the Yard's bed or hammock.
  pose?: 'sit' | 'lie';
  // A front paw raised, for a high five (the Yard's tricks, 0158).
  wave?: boolean;
  ears?: HoundEars;
  tail?: HoundTail;
  markings?: HoundMarkings;
  size?: number;
  animate?: boolean;
  // 'avatar': just the head and shoulders, square, still, for an avatar
  // circle (see Avatar and houndAvatar.ts).
  variant?: 'full' | 'avatar';
  // Bath day (0169): muddy paws and splashes after a long walk, or
  // sparkles and a few bubbles, fresh from a bath.
  mud?: boolean;
  fresh?: boolean;
  hairdo?: Hairdo | null;
  // Its moon form (the rank transformations, 0264): a crescent mark from
  // Tracker, a spiky mane from Hunter, glowing eyes from Alpha and a
  // silver moonlight aura as a Legend, each adding to the last. Left out,
  // its rank's; null, the plain hound (its owner switched it off).
  moon?: Rank['id'] | null;
}) {
  const asAvatar = variant === 'avatar';
  const motion = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!animate || asAvatar || mood === 'hungry') return;
    const happy = mood === 'happy';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(motion, {
          toValue: 1,
          duration: happy ? 380 : 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(motion, {
          toValue: 0,
          duration: happy ? 380 : 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(happy ? 900 : 200),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [animate, mood, motion]);

  const transform =
    mood === 'happy'
      ? [{ translateY: motion.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.04] }) }]
      : [{ scale: motion.interpolate({ inputRange: [0, 1], outputRange: [1, 1.02] }) }];

  const s = STAGES[asAvatar ? 'alpha' : rank];
  const breed = breedForItem(breedId);
  const g = breed ? breedGeometry(breed, s) : houndGeometry(s);
  const { bodyCy, headCy, eyeY, neckY, headR } = g;
  const neck = kennelItemById(neckId);
  const head = kennelItemById(headId);
  const face = kennelItemById(faceId);
  const bodyItem = kennelItemById(bodyId);
  const feetItem = kennelItemById(feetId);
  // Over the body and paws, under the head and ears.
  const clothes =
    bodyItem || feetItem ? (
      <G>
        {bodyItem && <BodyItem item={bodyItem} g={g} />}
        {feetItem && <FeetItem item={feetItem} />}
      </G>
    ) : null;
  const palette = breedCoatColors(breed, coatId);
  const { coat: COAT, dark: COAT_DARK, light: LIGHT, eyeSpots } = palette;
  const tailX = 100 + s.bodyRx - 10;
  const tailY = bodyCy + 14;

  // The hound's own body and head (a breed draws its own, BreedBody).
  const houndBody = (
    <>
              {/* Tail, behind the body. */}
              <Path
                d={
                  tail === 'curly'
                    ? `M ${tailX} ${tailY} Q ${tailX + 34} ${tailY - 4} ${tailX + 30} ${tailY - 30} Q ${tailX + 26} ${tailY - 48} ${tailX + 12} ${tailY - 38} Q ${tailX + 4} ${tailY - 28} ${tailX + 18} ${tailY - 24}`
                    : tail === 'stubby'
                      ? `M ${tailX} ${tailY} L ${tailX + 18} ${tailY - 8}`
                      : `M ${tailX} ${tailY} Q ${tailX + 40} ${tailY - 8} ${tailX + 36} ${tailY - 44}`
                }
                stroke={COAT}
                strokeWidth={tail === 'stubby' ? 13 : 11}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />

              {/* Body, haunches, chest, front legs. */}
              <Ellipse cx={100 - s.bodyRx * 0.62} cy={bodyCy + s.bodyRy * 0.5} rx={s.bodyRx * 0.45} ry={s.bodyRy * 0.4} fill={COAT_DARK} />
              <Ellipse cx={100 + s.bodyRx * 0.62} cy={bodyCy + s.bodyRy * 0.5} rx={s.bodyRx * 0.45} ry={s.bodyRy * 0.4} fill={COAT_DARK} />
              <Ellipse cx={100} cy={bodyCy} rx={s.bodyRx} ry={s.bodyRy} fill={COAT} />
              {(rank === 'alpha' || rank === 'legend') && (
                <Ellipse cx={100} cy={bodyCy - s.bodyRy * 0.55} rx={s.bodyRx * 0.85} ry={s.bodyRy * 0.35} fill={COAT_DARK} opacity={0.55} />
              )}
              {markings === 'spots' && (
                <>
                  <Circle cx={100 - s.bodyRx * 0.68} cy={bodyCy - s.bodyRy * 0.15} r={7} fill={COAT_DARK} />
                  <Circle cx={100 - s.bodyRx * 0.6} cy={bodyCy + s.bodyRy * 0.22} r={5} fill={COAT_DARK} />
                  <Circle cx={100 + s.bodyRx * 0.7} cy={bodyCy + s.bodyRy * 0.05} r={8} fill={COAT_DARK} />
                  <Circle cx={100 + s.bodyRx * 0.55} cy={bodyCy - s.bodyRy * 0.4} r={4.5} fill={COAT_DARK} />
            </>
          )}
          <Ellipse cx={100} cy={bodyCy + 6} rx={s.bodyRx * 0.5} ry={s.bodyRy * 0.68} fill={LIGHT} />
          <Rect x={100 - 30} y={bodyCy + s.bodyRy * 0.35} width={20} height={s.bodyRy * 0.62} rx={10} fill={COAT} />
          <Rect x={100 + 10} y={bodyCy + s.bodyRy * 0.35} width={20} height={s.bodyRy * 0.62} rx={10} fill={COAT} />
          <Ellipse cx={100 - 20} cy={198} rx={13} ry={7} fill={LIGHT} />
          <Ellipse cx={100 + 20} cy={198} rx={13} ry={7} fill={LIGHT} />
    </>
  );
  const houndHead = (
    <>
          {/* Head, with its ears: long and floppy over its sides, short,
              or perked up on top. */}
          {ears === 'perky' &&
            [-1, 1].map((side) => (
              <G key={side}>
                <Path
                  d={`M ${100 + side * s.headR * 0.2} ${headCy - s.headR * 0.85} L ${100 + side * s.headR * 0.95} ${headCy - s.headR * 1.45} L ${100 + side * s.headR * 0.92} ${headCy - s.headR * 0.35} Z`}
                  fill={COAT_DARK}
                  strokeLinejoin="round"
                />
                <Path
                  d={`M ${100 + side * s.headR * 0.42} ${headCy - s.headR * 0.8} L ${100 + side * s.headR * 0.86} ${headCy - s.headR * 1.2} L ${100 + side * s.headR * 0.82} ${headCy - s.headR * 0.55} Z`}
                  fill={LIGHT}
                  opacity={0.7}
                />
              </G>
            ))}
          <Circle cx={100} cy={headCy} r={s.headR} fill={COAT} />
          {ears !== 'perky' &&
            [-1, 1].map((side) => {
              const len = ears === 'short' ? s.ear * 0.55 : s.ear;
              const cx = 100 + side * s.headR * 0.9;
              const cy = ears === 'short' ? headCy - s.headR * 0.25 + len * 0.28 : headCy + len * 0.28;
              return (
                <Ellipse
                  key={side}
                  cx={cx}
                  cy={cy}
                  rx={ears === 'short' ? 13 : 15}
                  ry={len * 0.56}
                  fill={COAT_DARK}
                  transform={`rotate(${-side * (ears === 'short' ? 30 : 14)} ${cx} ${cy})`}
                />
              );
            })}
          {markings === 'eye_patch' && <Ellipse cx={83} cy={eyeY + 1} rx={15} ry={13} fill={COAT_DARK} />}
          {eyeSpots && (
            <>
              <Ellipse cx={83} cy={eyeY - 10} rx={6} ry={4} fill={LIGHT} />
              <Ellipse cx={117} cy={eyeY - 10} rx={6} ry={4} fill={LIGHT} />
            </>
          )}
          <Ellipse cx={100} cy={headCy + 18} rx={27} ry={20} fill={LIGHT} />
          <Ellipse cx={100} cy={headCy + 9} rx={9.5} ry={7} fill={NOSE} />
          <Path d={`M 100 ${headCy + 15} L 100 ${headCy + 21}`} stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
    </>
  );
  const bodyPart = breed ? <BreedBody breed={breed} g={g} palette={palette} part="body" /> : houndBody;
  const headPart = breed ? <BreedBody breed={breed} g={g} palette={palette} part="head" /> : houndHead;
  // Lying down (the Yard's bed and hammock): the body squashed flat from
  // the ground up, and the head lowered onto it.
  const lying = pose === 'lie' && !asAvatar;
  const moonRank = moon === undefined ? rank : moon;
  const moonStep = moonRank ? MOON_ORDER.indexOf(moonRank) : 0;
  const bodyTop = bodyCy - g.bodyRy;
  const headDrop = lying ? (200 - (200 - bodyTop) * LIE_SY - bodyTop) * 0.82 : 0;

  return (
    <Animated.View style={{ width: size, height: asAvatar ? size : size * 1.2, transform }}>
      <Svg width={size} height={asAvatar ? size : size * 1.2} viewBox={asAvatar ? `38 ${headCy - (hairdo && !head ? 62 : 52)} 124 124` : '0 -30 200 240'}>
        <Defs>
          <RadialGradient id="aura" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={moonStep >= 4 ? MOONLIGHT : '#e0b84f'} stopOpacity="0.55" />
            <Stop offset="1" stopColor={moonStep >= 4 ? MOONLIGHT : '#e0b84f'} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="moonEye" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={MOON_EYE} stopOpacity="0.9" />
            <Stop offset="1" stopColor={MOON_EYE} stopOpacity="0" />
          </RadialGradient>
        </Defs>

        {!asAvatar && (rank === 'legend' || moonStep >= 4) && <Circle cx={100} cy={115} r={100} fill="url(#aura)" />}
        {!asAvatar && moonStep >= 4 && <MoonStars />}
        {!asAvatar && <Ellipse cx={100} cy={204} rx={(g.bodyRx + 12) * s.scale} ry={6} fill="#000" opacity={0.15} />}
        <G transform={`translate(${100 * (1 - s.scale)} ${200 * (1 - s.scale)}) scale(${s.scale})`}>
          {lying ? (
            <>
              {/* Lying down: the body flattened along the ground, the front
                  paws out in front, and the head resting lower. */}
              <G transform={`translate(${100 * (1 - LIE_SX)} ${200 * (1 - LIE_SY)}) scale(${LIE_SX} ${LIE_SY})`}>
                {bodyPart}
                {bodyItem && <BodyItem item={bodyItem} g={g} />}
              </G>
              <Ellipse cx={80} cy={198} rx={15} ry={8} fill={LIGHT} />
              <Ellipse cx={120} cy={198} rx={15} ry={8} fill={LIGHT} />
              {feetItem && <FeetItem item={feetItem} />}
            </>
          ) : (
            <>
              {bodyPart}
              {clothes}
              {wave && (
                <G>
                  <Path d={`M 116 ${bodyCy + 6} Q 138 ${bodyCy - 10} 150 ${headCy + 22}`} stroke={COAT} strokeWidth={18} strokeLinecap="round" fill="none" />
                  <Ellipse cx={152} cy={headCy + 16} rx={12} ry={11} fill={LIGHT} />
                  <Path d={`M 146 ${headCy + 9} V ${headCy + 14} M 152 ${headCy + 8} V ${headCy + 13} M 158 ${headCy + 9} V ${headCy + 14}`} stroke={COAT_DARK} strokeWidth={1.6} strokeLinecap="round" />
                </G>
              )}
            </>
          )}
          {mud && !asAvatar && <Mud bodyCy={bodyCy} bodyRx={s.bodyRx} bodyRy={s.bodyRy} lying={lying} />}
          <G transform={headDrop ? `translate(0 ${headDrop})` : undefined}>
            {moonStep >= 2 && <MoonRuff headCy={headCy} headR={headR} dark={COAT_DARK} light={LIGHT} big={moonStep >= 3} />}
            {headPart}
            {neck && <NeckItem item={neck} y={neckY} width={headR * 1.25} />}

            <Face mood={mood} headCy={headCy + g.faceDy} eyeY={eyeY} />
            {moonStep >= 3 && mood !== 'sleepy' && <MoonEyes eyeY={eyeY} />}
            {moonStep >= 1 && !head && <MoonMark headCy={headCy} headR={headR} />}
            {face && <FaceItem item={face} eyeY={eyeY} />}
            {hairdo && !head && <HairdoArt kind={hairdo} headCy={headCy} headR={headR} coat={COAT} dark={COAT_DARK} light={LIGHT} />}
            {head && <HeadItem item={head} headCy={headCy} headR={headR} />}

            {mud && !asAvatar && <Ellipse cx={118} cy={headCy - 12} rx={6} ry={4} fill={MUD} opacity={0.85} />}
            {!asAvatar && mood === 'sleepy' && (
              <SvgText x={150} y={headCy - headR + 4} fontSize={22} fontWeight="bold" fill="#8a8fa3">
                z
              </SvgText>
            )}
          </G>
        </G>
        {fresh && !asAvatar && <Sparkles />}
      </Svg>
    </Animated.View>
  );
}

const MUD = '#6b4a2b';

// Moon forms (the rank transformations, kennel/moonForms.ts).
const MOON_ORDER: Rank['id'][] = ['pup', 'tracker', 'hunter', 'alpha', 'legend'];
const MOONLIGHT = '#bcd4ff';
const MOON_EYE = '#ffd25e';

// A crescent on the forehead, from Tracker.
function MoonMark({ headCy, headR }: { headCy: number; headR: number }) {
  const cx = 100;
  const cy = headCy - headR * 0.6;
  const r = 10;
  // Outer arc round the left, inner arc back: a crescent opening right.
  return (
    <Path
      d={`M ${cx + 2} ${cy - r} A ${r} ${r} 0 1 0 ${cx + 2} ${cy + r} A ${r * 0.72} ${r * 0.8} 0 1 1 ${cx + 2} ${cy - r} Z`}
      fill="#ffd25e"
      stroke="#8a5a12"
      strokeWidth={1}
    />
  );
}

// A spiky mane round the face, behind the head: cheeks and chin from
// Hunter, all the way round and longer from Alpha.
function MoonRuff({ headCy, headR, dark, light, big }: { headCy: number; headR: number; dark: string; light: string; big: boolean }) {
  const from = big ? -35 : 5;
  const to = big ? 215 : 175;
  const n = big ? 15 : 10;
  const tip = headR * (big ? 1.42 : 1.24);
  const base = headR * 0.92;
  const step = (to - from) / n;
  const rad = (d: number) => (d * Math.PI) / 180;
  const pt = (a: number, r: number) => `${100 + Math.cos(rad(a)) * r} ${headCy + Math.sin(rad(a)) * r}`;
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = from + i * step;
    const lean = i < n / 2 ? -step * 0.25 : step * 0.25;
    d += `M ${pt(a, base)} L ${pt(a + step / 2 + lean, tip * (i % 2 ? 0.94 : 1))} L ${pt(a + step, base)} Z `;
  }
  return (
    <G>
      <Path d={d} fill={dark} strokeLinejoin="round" />
      <Path
        d={Array.from({ length: n }, (_, i) => `M ${pt(from + (i + 0.5) * step, base * 1.02)} L ${pt(from + (i + 0.5) * step, tip * 0.88)}`).join(' ')}
        stroke={light}
        strokeWidth={1.6}
        opacity={0.35}
        strokeLinecap="round"
      />
    </G>
  );
}

// Glowing eyes, from Alpha: a warm glow behind gold irises.
function MoonEyes({ eyeY }: { eyeY: number }) {
  return (
    <G>
      {[83, 117].map((x) => (
        <G key={x}>
          <Circle cx={x} cy={eyeY} r={13} fill="url(#moonEye)" opacity={0.7} />
          <Circle cx={x} cy={eyeY} r={4.2} fill={MOON_EYE} />
          <Circle cx={x} cy={eyeY} r={1.8} fill={INK} />
          <Circle cx={x + 1.6} cy={eyeY - 1.8} r={1.2} fill="#fff" />
        </G>
      ))}
    </G>
  );
}

// A Legend's moonlight: a few stars drifting in the aura.
function MoonStars() {
  const stars = [
    [30, 40, 3],
    [168, 28, 2.4],
    [178, 110, 3.2],
    [22, 128, 2.2],
    [150, 70, 1.8],
    [52, 86, 1.6],
  ];
  return (
    <G>
      {stars.map(([x, y, r], i) => (
        <Path
          key={i}
          d={`M ${x} ${y - r * 2} L ${x + r * 0.5} ${y - r * 0.5} L ${x + r * 2} ${y} L ${x + r * 0.5} ${y + r * 0.5} L ${x} ${y + r * 2} L ${x - r * 0.5} ${y + r * 0.5} L ${x - r * 2} ${y} L ${x - r * 0.5} ${y - r * 0.5} Z`}
          fill="#eef3ff"
          opacity={0.85}
        />
      ))}
    </G>
  );
}

// Muddy paws, splashes up the legs and a smear on the side.
function Mud({ bodyCy, bodyRx, bodyRy, lying }: { bodyCy: number; bodyRx: number; bodyRy: number; lying: boolean }) {
  return (
    <G>
      {[80, 120].map((x) => (
        <G key={x}>
          {/* Paws dipped in it, and splashes up the legs. */}
          <Ellipse cx={x} cy={198} rx={16} ry={8.5} fill={MUD} />
          {!lying && <Rect x={x - 10} y={183} width={20} height={14} rx={6} fill={MUD} />}
          <Circle cx={x - 9} cy={lying ? 189 : 176} r={3.6} fill={MUD} />
          <Circle cx={x + 7} cy={lying ? 186 : 171} r={2.8} fill={MUD} />
        </G>
      ))}
      {!lying && (
        <>
          <Ellipse cx={100 - bodyRx * 0.62} cy={bodyCy + bodyRy * 0.7} rx={15} ry={9} fill={MUD} />
          <Ellipse cx={100 + bodyRx * 0.62} cy={bodyCy + bodyRy * 0.7} rx={15} ry={9} fill={MUD} />
        </>
      )}
      <Ellipse cx={100 - bodyRx * 0.5} cy={bodyCy - (lying ? -12 : bodyRy * 0.12)} rx={11} ry={7} fill={MUD} opacity={0.9} />
      <Circle cx={100 - bodyRx * 0.72} cy={bodyCy + (lying ? 16 : bodyRy * 0.12)} r={3.5} fill={MUD} />
      <Circle cx={100 + bodyRx * 0.42} cy={bodyCy + (lying ? 14 : bodyRy * 0.28)} r={5} fill={MUD} opacity={0.9} />
      <Circle cx={100 + bodyRx * 0.58} cy={bodyCy + (lying ? 8 : bodyRy * 0.1)} r={2.6} fill={MUD} />
    </G>
  );
}

// Fresh from a bath: sparkles, and a bubble or two.
// The 'do, on top of the head (see Hairdo).
function HairdoArt({
  kind,
  headCy,
  headR,
  coat,
  dark,
  light,
}: {
  kind: Hairdo;
  headCy: number;
  headR: number;
  coat: string;
  dark: string;
  light: string;
}) {
  const top = headCy - headR;
  if (kind === 'fluffy') {
    // A soft puff of fur on top.
    return (
      <G>
        {[
          [-0.3, 0.14, 0.24],
          [0.3, 0.14, 0.24],
          [-0.14, -0.04, 0.27],
          [0.14, -0.04, 0.27],
          [0, -0.16, 0.25],
        ].map(([dx, dy, r], i) => (
          <Circle key={i} cx={100 + dx * headR} cy={top + dy * headR + 6} r={r * headR} fill={coat} stroke="rgba(255,255,255,0.55)" strokeWidth={2} />
        ))}
        <Ellipse cx={100 - headR * 0.1} cy={top - headR * 0.12} rx={headR * 0.12} ry={headR * 0.06} fill={light} opacity={0.7} />
      </G>
    );
  }
  if (kind === 'curl') {
    // One neat curl at the front.
    const x = 100;
    const y = top + 4;
    return (
      <Path
        d={`M ${x - 8} ${y + 8} C ${x - 10} ${y - 14}, ${x + 18} ${y - 20}, ${x + 14} ${y - 4} C ${x + 11} ${y + 6}, ${x - 2} ${y + 2}, ${x + 3} ${y - 6}`}
        stroke={dark}
        strokeWidth={5}
        strokeLinecap="round"
        fill="none"
      />
    );
  }
  if (kind === 'spiky') {
    // A little mohawk, five spikes down the middle.
    const spikes = [-2, -1, 0, 1, 2];
    return (
      <G>
        {spikes.map((k) => {
          const x = 100 + k * headR * 0.15;
          const base = top + Math.abs(k) * 3 + 8;
          const h = headR * (0.42 - Math.abs(k) * 0.07);
          return <Path key={k} d={`M ${x - 7} ${base} L ${x + k * 2} ${base - h} L ${x + 7} ${base} Z`} fill={dark} strokeLinejoin="round" />;
        })}
      </G>
    );
  }
  if (kind === 'bow') {
    // A small tuft tied up with a pink ribbon.
    const x = 100 + headR * 0.32;
    const y = top + 4;
    return (
      <G>
        <Ellipse cx={x} cy={y - 6} rx={headR * 0.16} ry={headR * 0.22} fill={coat} stroke={dark} strokeWidth={1.6} />
        <Path d={`M ${x} ${y} L ${x - 16} ${y - 9} L ${x - 16} ${y + 9} Z`} fill="#f06aa0" strokeLinejoin="round" />
        <Path d={`M ${x} ${y} L ${x + 16} ${y - 9} L ${x + 16} ${y + 9} Z`} fill="#f06aa0" strokeLinejoin="round" />
        <Circle cx={x} cy={y} r={5} fill="#d94a85" />
      </G>
    );
  }
  // Messy: towel-dried tufts sticking out every which way.
  return (
    <G>
      {[
        [-0.45, -40],
        [-0.25, -15],
        [-0.05, 8],
        [0.15, -20],
        [0.35, 25],
        [0.55, 45],
      ].map(([dx, angle], i) => {
        const x = 100 + dx * headR;
        const y = top + Math.abs(dx) * headR * 0.4 + 4;
        const len = 14 + (i % 3) * 4;
        const rad = ((angle - 90) * Math.PI) / 180;
        return (
          <Path
            key={i}
            d={`M ${x} ${y} Q ${x + Math.cos(rad) * len * 0.6 + 4} ${y + Math.sin(rad) * len * 0.6} ${x + Math.cos(rad) * len} ${y + Math.sin(rad) * len}`}
            stroke={dark}
            strokeWidth={4}
            strokeLinecap="round"
            fill="none"
          />
        );
      })}
    </G>
  );
}

function Sparkles() {
  const star = (x: number, y: number, r: number, c: string) => (
    <Path
      key={`${x}-${y}`}
      d={`M ${x} ${y - r} Q ${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y} Q ${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r} Q ${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y} Q ${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r} Z`}
      fill={c}
    />
  );
  return (
    <G>
      {star(30, 66, 14, '#ffd84a')}
      {star(172, 40, 16, '#ffd84a')}
      {star(166, 138, 11, '#8fd0f2')}
      {star(38, 148, 9, '#8fd0f2')}
      {star(104, -14, 9, '#ffd84a')}
      <Circle cx={150} cy={10} r={8} fill="#e6f6fd" stroke="#7fc4ea" strokeWidth={2} />
      <Circle cx={50} cy={24} r={6} fill="#e6f6fd" stroke="#7fc4ea" strokeWidth={1.6} />
    </G>
  );
}

// Where everything sits for this stage: the body's centre, the head's,
// the eyes, the collar line, and how far down the mouth is from the
// head's centre (faceDy; the poodle's long muzzle puts it lower).
interface Geometry {
  bodyRx: number;
  bodyRy: number;
  bodyCy: number;
  headR: number;
  headCy: number;
  eyeY: number;
  neckY: number;
  faceDy: number;
}

type Stage = (typeof STAGES)[Rank['id']];

function houndGeometry(s: Stage): Geometry {
  const bodyCy = 200 - s.bodyRy;
  const headCy = bodyCy - s.bodyRy * 0.85 - s.headR * 0.5;
  return { bodyRx: s.bodyRx, bodyRy: s.bodyRy, bodyCy, headR: s.headR, headCy, eyeY: headCy - 4, neckY: headCy + s.headR - 7, faceDy: 0 };
}

function breedGeometry(breed: HoundBreed, s: Stage): Geometry {
  switch (breed) {
    case 'corgi': {
      // Long and low, so a wider, flatter body and a slightly smaller head.
      const bodyRx = s.bodyRx * 1.18;
      const bodyRy = s.bodyRy * 0.76;
      const headR = s.headR * 0.95;
      const bodyCy = 200 - bodyRy - 4;
      const headCy = bodyCy - bodyRy * 0.8 - headR * 0.55;
      return { bodyRx, bodyRy, bodyCy, headR, headCy, eyeY: headCy - 2, neckY: headCy + headR - 6, faceDy: 0 };
    }
    case 'poodle': {
      const bodyRx = s.bodyRx * 0.96;
      const bodyRy = s.bodyRy * 0.93;
      const headR = s.headR * 0.91;
      const bodyCy = 200 - bodyRy - 2;
      const headCy = bodyCy - bodyRy * 0.85 - headR * 0.6;
      return { bodyRx, bodyRy, bodyCy, headR, headCy, eyeY: headCy - 4, neckY: headCy + headR - 4, faceDy: 6 };
    }
    case 'frenchie': {
      // Stocky, with a wide flat head.
      const bodyRx = s.bodyRx * 1.07;
      const bodyRy = s.bodyRy * 0.86;
      const headR = s.headR * 1.05;
      const bodyCy = 200 - bodyRy - 2;
      const headCy = bodyCy - bodyRy * 0.8 - headR * 0.45;
      return { bodyRx, bodyRy, bodyCy, headR, headCy, eyeY: headCy - 2, neckY: headCy + headR - 10, faceDy: 4 };
    }
  }
}

const EAR_PINK = '#f0a8a8';

// Everything but the face and accessories for a breed: tail, body, legs,
// ears, head and muzzle. Same flat shapes as the hound, same coat
// palette (a coat item recolours it), so it reads as the same family.
function BreedBody({ breed, g, palette, part }: { breed: HoundBreed; g: Geometry; palette: CoatColors; part: 'body' | 'head' }) {
  const { coat: COAT, dark: DARK, light: LIGHT } = palette;
  const { bodyRx, bodyRy, bodyCy, headR, headCy, eyeY } = g;

  if (breed === 'corgi') {
    return (
      part === 'body' ? (
        <G>
        <Circle cx={100 + bodyRx - 6} cy={bodyCy + 8} r={9} fill={LIGHT} />
        <Ellipse cx={100 - bodyRx * 0.66} cy={bodyCy + bodyRy * 0.45} rx={bodyRx * 0.4} ry={bodyRy * 0.42} fill={DARK} />
        <Ellipse cx={100 + bodyRx * 0.66} cy={bodyCy + bodyRy * 0.45} rx={bodyRx * 0.4} ry={bodyRy * 0.42} fill={DARK} />
        <Ellipse cx={100} cy={bodyCy} rx={bodyRx} ry={bodyRy} fill={COAT} />
        <Ellipse cx={100} cy={bodyCy - bodyRy * 0.5} rx={bodyRx * 0.9} ry={bodyRy * 0.32} fill={DARK} opacity={0.4} />
        <Ellipse cx={100} cy={bodyCy + 10} rx={bodyRx * 0.46} ry={bodyRy * 0.7} fill={LIGHT} />
        {/* Short legs in white socks. */}
        <Rect x={70} y={bodyCy + bodyRy * 0.5} width={20} height={bodyRy * 0.5} rx={10} fill={COAT} />
        <Rect x={110} y={bodyCy + bodyRy * 0.5} width={20} height={bodyRy * 0.5} rx={10} fill={COAT} />
        <Rect x={70} y={bodyCy + bodyRy * 0.78} width={20} height={bodyRy * 0.3} rx={10} fill={LIGHT} />
        <Rect x={110} y={bodyCy + bodyRy * 0.78} width={20} height={bodyRy * 0.3} rx={10} fill={LIGHT} />
        <Ellipse cx={80} cy={198} rx={13} ry={7} fill={LIGHT} />
        <Ellipse cx={120} cy={198} rx={13} ry={7} fill={LIGHT} />
        </G>
      ) : (
        <G>
        {/* Big upright ears, pink inside. */}
        {[-1, 1].map((side) => {
          const bx = 100 + side * headR * 0.45;
          const tipx = 100 + side * headR * 1.05;
          const tipy = headCy - headR * 1.55;
          return (
            <G key={side}>
              <Path
                d={`M ${bx} ${headCy - headR * 0.7} Q ${tipx - side * 4} ${tipy + 6} ${tipx} ${tipy} Q ${100 + side * headR * 1.08} ${headCy - headR * 0.8} ${100 + side * headR * 0.98} ${headCy - headR * 0.2} Z`}
                fill={COAT}
              />
              <Path
                d={`M ${100 + side * headR * 0.6} ${headCy - headR * 0.68} Q ${tipx - side * 6} ${tipy + 16} ${tipx - side * 3} ${tipy + 10} Q ${100 + side * headR * 0.98} ${headCy - headR * 0.78} ${100 + side * headR * 0.9} ${headCy - headR * 0.32} Z`}
                fill={EAR_PINK}
                opacity={0.85}
              />
            </G>
          );
        })}
        <Ellipse cx={100} cy={headCy} rx={headR * 1.02} ry={headR * 0.94} fill={COAT} />
        {/* White blaze down the forehead into the muzzle. */}
        <Path d={`M 93 ${headCy - headR * 0.9} Q 100 ${headCy - headR} 107 ${headCy - headR * 0.9} L 112 ${headCy + 6} L 88 ${headCy + 6} Z`} fill={LIGHT} />
        <Ellipse cx={100} cy={headCy + 18} rx={30} ry={19} fill={LIGHT} />
        <Ellipse cx={100} cy={headCy + 9} rx={9} ry={6.5} fill={NOSE} />
        <Path d={`M 100 ${headCy + 15} L 100 ${headCy + 21}`} stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
        <Ellipse cx={80} cy={eyeY - 12} rx={6} ry={3.5} fill={DARK} opacity={0.35} />
        <Ellipse cx={120} cy={eyeY - 12} rx={6} ry={3.5} fill={DARK} opacity={0.35} />
        </G>
      )
    );
  }

  if (breed === 'poodle') {
    const curl = LIGHT;
    return (
      part === 'body' ? (
        <G>
        {/* Tail: a stick with a pom. */}
        <Path d={`M ${100 + bodyRx - 10} ${bodyCy + 10} L ${100 + bodyRx + 16} ${bodyCy - 34}`} stroke={COAT} strokeWidth={7} strokeLinecap="round" />
        <Puff cx={100 + bodyRx + 18} cy={bodyCy - 42} r={13} base={COAT} top={curl} />
        <Puff cx={100 - bodyRx * 0.72} cy={bodyCy + bodyRy * 0.45} r={bodyRx * 0.4} base={DARK} top={COAT} />
        <Puff cx={100 + bodyRx * 0.72} cy={bodyCy + bodyRy * 0.45} r={bodyRx * 0.4} base={DARK} top={COAT} />
        <Puff cx={100} cy={bodyCy} r={bodyRx} base={COAT} top={curl} sy={bodyRy / bodyRx} />
        <Ellipse cx={100} cy={bodyCy + 8} rx={bodyRx * 0.42} ry={bodyRy * 0.6} fill={LIGHT} opacity={0.8} />
        {/* Slim legs with pom cuffs. */}
        <Rect x={73} y={bodyCy + bodyRy * 0.4} width={14} height={bodyRy * 0.55} rx={7} fill={COAT} />
        <Rect x={113} y={bodyCy + bodyRy * 0.4} width={14} height={bodyRy * 0.55} rx={7} fill={COAT} />
        <Puff cx={80} cy={193} r={12} base={COAT} top={curl} />
        <Puff cx={120} cy={193} r={12} base={COAT} top={curl} />
        </G>
      ) : (
        <G>
        {/* Long curly ears, behind the head: solid, so they read as ears
            and not a shadow on the body. */}
        {[-1, 1].map((side) => (
          <Puff key={side} cx={100 + side * headR * 0.98} cy={headCy + 18} r={13} base={DARK} top={COAT} sy={1.9} />
        ))}
        <Circle cx={100} cy={headCy} r={headR} fill={COAT} />
        {/* Topknot. */}
        <Puff cx={100} cy={headCy - headR * 0.92} r={20} base={COAT} top={curl} sx={1.4} sy={0.85} />
        {/* Long muzzle. */}
        <Ellipse cx={100} cy={headCy + 22} rx={19} ry={22} fill={LIGHT} />
        <Ellipse cx={100} cy={headCy + 12} rx={8.5} ry={6.5} fill={NOSE} />
        <Path d={`M 100 ${headCy + 18} L 100 ${headCy + 26}`} stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
        </G>
      )
    );
  }

  // French bulldog.
  return (
    part === 'body' ? (
      <G>
      <Circle cx={100 + bodyRx - 8} cy={bodyCy + 12} r={7} fill={DARK} />
      <Ellipse cx={100 - bodyRx * 0.64} cy={bodyCy + bodyRy * 0.48} rx={bodyRx * 0.44} ry={bodyRy * 0.42} fill={DARK} />
      <Ellipse cx={100 + bodyRx * 0.64} cy={bodyCy + bodyRy * 0.48} rx={bodyRx * 0.44} ry={bodyRy * 0.42} fill={DARK} />
      <Ellipse cx={100} cy={bodyCy} rx={bodyRx} ry={bodyRy} fill={COAT} />
      <Ellipse cx={100} cy={bodyCy - bodyRy * 0.5} rx={bodyRx * 0.9} ry={bodyRy * 0.35} fill={DARK} opacity={0.35} />
      <Ellipse cx={100} cy={bodyCy + 6} rx={bodyRx * 0.42} ry={bodyRy * 0.62} fill={LIGHT} />
      {/* Stout legs. */}
      <Rect x={68} y={bodyCy + bodyRy * 0.4} width={24} height={bodyRy * 0.58} rx={12} fill={COAT} />
      <Rect x={108} y={bodyCy + bodyRy * 0.4} width={24} height={bodyRy * 0.58} rx={12} fill={COAT} />
      <Ellipse cx={80} cy={198} rx={14} ry={7} fill={LIGHT} />
      <Ellipse cx={120} cy={198} rx={14} ry={7} fill={LIGHT} />
      </G>
    ) : (
      <G>
      {/* Bat ears, pink inside. */}
      {[-1, 1].map((side) => {
        const cx = 100 + side * headR * 0.78;
        const cy = headCy - headR * 0.95;
        return (
          <G key={side}>
            <Ellipse cx={cx} cy={cy} rx={15} ry={30} fill={COAT} transform={`rotate(${side * 12} ${cx} ${cy})`} />
            <Ellipse cx={cx} cy={cy + 2} rx={8.5} ry={21} fill={EAR_PINK} opacity={0.9} transform={`rotate(${side * 12} ${cx} ${cy})`} />
          </G>
        );
      })}
      <Ellipse cx={100} cy={headCy} rx={headR * 1.08} ry={headR * 0.9} fill={COAT} />
      {/* The dark mask round the muzzle, forehead wrinkles, jowls, a big short nose. */}
      <Ellipse cx={100} cy={headCy + 17} rx={31} ry={20} fill={DARK} opacity={0.85} />
      <Path d={`M 86 ${headCy - 22} Q 100 ${headCy - 27} 114 ${headCy - 22}`} stroke={DARK} strokeWidth={2.5} strokeLinecap="round" fill="none" opacity={0.7} />
      <Path d={`M 90 ${headCy - 15} Q 100 ${headCy - 19} 110 ${headCy - 15}`} stroke={DARK} strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.5} />
      <Ellipse cx={88} cy={headCy + 24} rx={13} ry={10} fill={LIGHT} opacity={0.35} />
      <Ellipse cx={112} cy={headCy + 24} rx={13} ry={10} fill={LIGHT} opacity={0.35} />
      <Ellipse cx={100} cy={headCy + 10} rx={12} ry={8} fill={NOSE} />
      <Path d={`M 100 ${headCy + 17} L 100 ${headCy + 23}`} stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
      </G>
    )
  );
}

// A puff of curly coat: a base ellipse ringed with small circles.
function Puff({ cx, cy, r, base, top, opacity = 1, sx = 1, sy = 1 }: { cx: number; cy: number; r: number; base: string; top: string; opacity?: number; sx?: number; sy?: number }) {
  const n = Math.max(6, Math.round(r / 4));
  return (
    <G opacity={opacity}>
      <Ellipse cx={cx} cy={cy} rx={r * sx} ry={r * sy} fill={base} />
      {Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return <Circle key={i} cx={cx + Math.cos(a) * r * sx * 0.82} cy={cy + Math.sin(a) * r * sy * 0.82} r={r * 0.32} fill={i % 2 ? top : base} />;
      })}
      <Ellipse cx={cx} cy={cy} rx={r * sx * 0.75} ry={r * sy * 0.75} fill={base} />
    </G>
  );
}

function Face({ mood, headCy, eyeY }: { mood: HoundMood; headCy: number; eyeY: number }) {
  const eyes = [100 - 17, 100 + 17];
  const mouthY = headCy + 22;
  return (
    <G>
      {eyes.map((x) =>
        mood === 'happy' ? (
          <Path
            key={x}
            d={`M ${x - 7} ${eyeY + 2} Q ${x} ${eyeY - 7} ${x + 7} ${eyeY + 2}`}
            stroke={INK}
            strokeWidth={4}
            strokeLinecap="round"
            fill="none"
          />
        ) : mood === 'sleepy' ? (
          <Path
            key={x}
            d={`M ${x - 7} ${eyeY} Q ${x} ${eyeY + 5} ${x + 7} ${eyeY}`}
            stroke={INK}
            strokeWidth={3.5}
            strokeLinecap="round"
            fill="none"
          />
        ) : (
          <G key={x}>
            <Circle cx={x} cy={eyeY} r={6} fill={INK} />
            <Circle cx={x + 2} cy={eyeY - 2} r={2} fill="#fff" />
          </G>
        ),
      )}
      {mood === 'hungry' && (
        <>
          <Path d={`M 74 ${eyeY - 10} L 90 ${eyeY - 14}`} stroke={INK} strokeWidth={3} strokeLinecap="round" />
          <Path d={`M 126 ${eyeY - 10} L 110 ${eyeY - 14}`} stroke={INK} strokeWidth={3} strokeLinecap="round" />
        </>
      )}
      {mood === 'happy' ? (
        <>
          <Path d={`M 88 ${mouthY} Q 100 ${mouthY + 17} 112 ${mouthY} Z`} fill="#8c2f2f" />
          <Ellipse cx={100} cy={mouthY + 9} rx={6} ry={5} fill="#f08a9a" />
          <Circle cx={72} cy={headCy + 14} r={6} fill="#f08a9a" opacity={0.45} />
          <Circle cx={128} cy={headCy + 14} r={6} fill="#f08a9a" opacity={0.45} />
        </>
      ) : mood === 'okay' ? (
        <Path d={`M 91 ${mouthY} Q 100 ${mouthY + 7} 109 ${mouthY}`} stroke={INK} strokeWidth={2.5} strokeLinecap="round" fill="none" />
      ) : mood === 'hungry' ? (
        <Path
          d={`M 91 ${mouthY + 5} Q 100 ${mouthY - 2} 109 ${mouthY + 5}`}
          stroke={INK}
          strokeWidth={2.5}
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <Path d={`M 94 ${mouthY + 2} L 106 ${mouthY + 2}`} stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
      )}
    </G>
  );
}

function NeckItem({ item, y, width }: { item: KennelItem; y: number; width: number }) {
  // The Prize Counter's (0243): a red collar with a gold 7, and navy with
  // gold stitching and a gold paw medallion.
  if (item.kind === 'luckytag') {
    return (
      <G>
        <Rect x={100 - width / 2} y={y} width={width} height={8} rx={4} fill={item.color} />
        <Circle cx={100} cy={y + 9} r={3} fill="none" stroke="#b8902f" strokeWidth={1.5} />
        <Circle cx={100} cy={y + 19} r={9} fill={item.accent ?? '#f0c24a'} stroke="#b8902f" strokeWidth={1.5} />
        <SvgText x={100} y={y + 24} fontSize={12} fontWeight="bold" textAnchor="middle" fill="#d94a4a">
          7
        </SvgText>
      </G>
    );
  }
  if (item.kind === 'goldhound') {
    return (
      <G>
        <Rect x={100 - width / 2} y={y} width={width} height={11} rx={5.5} fill={item.color} />
        <Path d={`M ${100 - width / 2 + 5} ${y + 5.5} H ${100 + width / 2 - 5}`} stroke={item.accent ?? '#f0c24a'} strokeWidth={1.5} strokeDasharray="3 3" />
        <Circle cx={100} cy={y + 17} r={8} fill={item.accent ?? '#f0c24a'} stroke="#b8902f" strokeWidth={1.5} />
        <Ellipse cx={100} cy={y + 19} rx={3} ry={2.4} fill="#7a5a14" />
        <Circle cx={97} cy={y + 15} r={1.2} fill="#7a5a14" />
        <Circle cx={100} cy={y + 13.8} r={1.2} fill="#7a5a14" />
        <Circle cx={103} cy={y + 15} r={1.2} fill="#7a5a14" />
      </G>
    );
  }
  if (item.kind === 'bell') {
    // Hound Legends' Brass Bell (0500): a leather strap with a buckle and a
    // brass bell hanging under the chin, its mouth and clapper at the bottom.
    const bell = item.accent ?? '#e2b23c';
    const by = y + 12;
    return (
      <G>
        <Rect x={100 - width / 2} y={y} width={width} height={9} rx={4.5} fill={item.color} />
        <Path d={`M ${100 - width / 2 + 6} ${y + 4.5} H ${100 + width / 2 - 6}`} stroke="#5a3418" strokeWidth={1.2} strokeDasharray="2.5 2.5" />
        <Rect x={100 + width / 2 - 20} y={y + 1} width={8} height={7} rx={1.5} fill="none" stroke={bell} strokeWidth={1.6} />
        <Circle cx={100} cy={y + 9.5} r={2.6} fill="none" stroke="#a8841f" strokeWidth={1.6} />
        <Path d={`M ${100 - 7} ${by + 4} Q ${100 - 7} ${by - 2} 100 ${by - 2} Q ${100 + 7} ${by - 2} ${100 + 7} ${by + 4} L ${100 + 10} ${by + 14} Q 100 ${by + 17} ${100 - 10} ${by + 14} Z`} fill={bell} stroke="#a8841f" strokeWidth={1.5} strokeLinejoin="round" />
        <Path d={`M ${100 - 9} ${by + 11} Q 100 ${by + 13.5} ${100 + 9} ${by + 11}`} stroke="#a8841f" strokeWidth={1.4} fill="none" />
        <Circle cx={100} cy={by + 15.5} r={2.6} fill="#6b4f12" />
        <Ellipse cx={100 - 3} cy={by + 3} rx={1.6} ry={3} fill="#fff3c0" opacity={0.7} />
      </G>
    );
  }
  if (item.kind === 'bandana') {
    return (
      <G>
        <Path d={`M ${100 - width / 2} ${y} L ${100 + width / 2} ${y} L 100 ${y + 36} Z`} fill={item.color} />
        <Circle cx={88} cy={y + 8} r={2.5} fill={item.accent ?? '#fff'} opacity={0.8} />
        <Circle cx={110} cy={y + 10} r={2.5} fill={item.accent ?? '#fff'} opacity={0.8} />
        <Circle cx={100} cy={y + 22} r={2.5} fill={item.accent ?? '#fff'} opacity={0.8} />
      </G>
    );
  }
  return (
    <G>
      <Rect x={100 - width / 2} y={y} width={width} height={10} rx={5} fill={item.color} />
      <Circle cx={100} cy={y + 15} r={6} fill="#e0b84f" stroke="#b8902f" strokeWidth={1.5} />
    </G>
  );
}

function HeadItem({ item, headCy, headR }: { item: KennelItem; headCy: number; headR: number }) {
  const top = headCy - headR;
  if (item.kind === 'beanie') {
    return (
      <G>
        <Path
          d={`M ${100 - headR * 0.85} ${top + headR * 0.55} Q 100 ${top - headR * 0.55} ${100 + headR * 0.85} ${top + headR * 0.55} Z`}
          fill={item.color}
        />
        <Rect x={100 - headR * 0.9} y={top + headR * 0.42} width={headR * 1.8} height={11} rx={5.5} fill="#2f8f5a" />
        <Circle cx={100} cy={top - headR * 0.08} r={8} fill="#fff" />
      </G>
    );
  }
  if (item.kind === 'miner') {
    // Hound Legends' Miner's Helmet (0500): a hard hat with a ridge and a
    // brim, the lamp on the front, lit.
    const brim = top + headR * 0.5;
    const lamp = item.accent ?? '#fff3c0';
    return (
      <G>
        <Path
          d={`M ${100 - headR * 0.88} ${brim} Q ${100 - headR * 0.9} ${top - headR * 0.55} 100 ${top - headR * 0.58} Q ${100 + headR * 0.9} ${top - headR * 0.55} ${100 + headR * 0.88} ${brim} Z`}
          fill={item.color}
        />
        <Path d={`M 100 ${top - headR * 0.56} L 100 ${brim - 2}`} stroke="#b98222" strokeWidth={5} strokeLinecap="round" />
        <Ellipse cx={100} cy={brim + 1} rx={headR * 1.02} ry={6} fill={item.color} stroke="#b98222" strokeWidth={1.5} />
        <Rect x={100 - 11} y={brim - 22} width={22} height={17} rx={5} fill="#3a3a42" />
        <Circle cx={100} cy={brim - 13.5} r={7} fill={lamp} stroke="#c9a74a" strokeWidth={1.5} />
        <Circle cx={98} cy={brim - 15.5} r={2.2} fill="#ffffff" />
        <Ellipse cx={100 - headR * 0.45} cy={top - headR * 0.18} rx={5} ry={9} fill="#ffffff" opacity={0.25} transform={`rotate(-25 ${100 - headR * 0.45} ${top - headR * 0.18})`} />
      </G>
    );
  }
  if (item.kind === 'party') {
    return (
      <G>
        <Path d={`M ${84} ${top + 12} L ${116} ${top + 12} L ${104} ${top - 40} Z`} fill={item.color} />
        <Path d={`M ${89} ${top - 4} L ${110} ${top - 4}`} stroke="#ffd23f" strokeWidth={4} />
        <Path d={`M ${95} ${top - 22} L ${107} ${top - 22}`} stroke="#ffd23f" strokeWidth={4} />
        <Circle cx={104} cy={top - 42} r={6} fill="#ffd23f" />
      </G>
    );
  }
  if (item.kind === 'pumpkin') {
    // A small pumpkin sitting on top, with ribs and a stem and leaf.
    const cy = top - 6;
    return (
      <G>
        <Ellipse cx={100} cy={cy} rx={30} ry={20} fill={item.color} />
        <Ellipse cx={100} cy={cy} rx={17} ry={20} fill="none" stroke="#c96a12" strokeWidth={2} />
        <Ellipse cx={100} cy={cy} rx={5} ry={20} fill="none" stroke="#c96a12" strokeWidth={2} />
        <Path d={`M 100 ${cy - 19} Q 98 ${cy - 30} 104 ${cy - 32}`} stroke="#4f7a2b" strokeWidth={5} strokeLinecap="round" fill="none" />
        <Path d={`M 103 ${cy - 26} Q 116 ${cy - 34} 120 ${cy - 24} Q 110 ${cy - 22} 103 ${cy - 26} Z`} fill="#5f9a35" />
      </G>
    );
  }
  if (item.kind === 'santa') {
    // A floppy red hat leaning to one side, white band and pom.
    return (
      <G>
        <Path
          d={`M ${100 - headR * 0.82} ${top + headR * 0.5} Q ${100 - headR * 0.2} ${top - headR * 0.75} ${100 + headR * 0.55} ${top - headR * 0.35} Q ${100 + headR * 1.05} ${top - headR * 0.1} ${100 + headR * 1.05} ${top + headR * 0.42} L ${100 + headR * 0.82} ${top + headR * 0.5} Z`}
          fill={item.color}
        />
        <Rect x={100 - headR * 0.95} y={top + headR * 0.36} width={headR * 1.9} height={14} rx={7} fill={item.accent ?? '#fff'} />
        <Circle cx={100 + headR * 1.08} cy={top + headR * 0.42} r={9} fill={item.accent ?? '#fff'} />
      </G>
    );
  }
  if (item.kind === 'antlers') {
    // Two branched antlers on a headband, with a jingle bell.
    return (
      <G>
        {[-1, 1].map((side) => {
          const bx = 100 + side * headR * 0.45;
          const by = top + headR * 0.12;
          return (
            <G key={side}>
              <Path
                d={`M ${bx} ${by} Q ${bx + side * 6} ${by - 26} ${bx + side * 2} ${by - 44} M ${bx + side * 4} ${by - 22} Q ${bx + side * 18} ${by - 26} ${bx + side * 22} ${by - 38} M ${bx + side * 3} ${by - 34} Q ${bx - side * 8} ${by - 40} ${bx - side * 10} ${by - 50}`}
                stroke={item.color}
                strokeWidth={6}
                strokeLinecap="round"
                fill="none"
              />
            </G>
          );
        })}
        <Path d={`M ${100 - headR * 0.7} ${top + headR * 0.25} Q 100 ${top - headR * 0.12} ${100 + headR * 0.7} ${top + headR * 0.25}`} stroke={item.accent ?? '#d12f3f'} strokeWidth={5} fill="none" strokeLinecap="round" />
        <Circle cx={100} cy={top + 1} r={5} fill="#e0b84f" />
      </G>
    );
  }
  if (item.kind === 'pilgrim') {
    // A tall black hat with a brim and a gold-buckled band.
    const brim = top + 8;
    return (
      <G>
        <Ellipse cx={100} cy={brim} rx={40} ry={8} fill={item.color} />
        <Path d={`M 80 ${brim} L 84 ${brim - 44} L 116 ${brim - 44} L 120 ${brim} Z`} fill={item.color} />
        <Path d={`M 82 ${brim - 8} L 118 ${brim - 8}`} stroke="#6b6b78" strokeWidth={7} />
        <Rect x={95} y={brim - 13} width={10} height={10} rx={1.5} fill="none" stroke={item.accent ?? '#e0b84f'} strokeWidth={2.5} />
      </G>
    );
  }
  if (item.kind === 'turkey') {
    // A fan of tail feathers standing up behind the head, and a small
    // brown cap with a wattle.
    const cy = top + 6;
    const feathers = ['#8a4a1c', '#e07b2a', '#d94a4a', '#e0a94f', '#8a4a1c'];
    return (
      <G>
        {feathers.map((c, i) => {
          const angle = -50 + i * 25;
          return (
            <Ellipse key={i} cx={100} cy={cy - 24} rx={9} ry={26} fill={c} transform={`rotate(${angle} 100 ${cy + 4})`} />
          );
        })}
        <Ellipse cx={100} cy={cy} rx={22} ry={11} fill={item.color} />
        <Circle cx={100} cy={cy - 6} r={6} fill="#d94a4a" />
      </G>
    );
  }
  if (item.kind === 'witch') {
    // A wide brim and a tall, crooked point, with a band.
    const brim = top + 10;
    return (
      <G>
        <Ellipse cx={100} cy={brim} rx={46} ry={9} fill={item.color} />
        <Path d={`M 78 ${brim} L 96 ${brim - 52} Q 104 ${brim - 64} 118 ${brim - 58} L 106 ${brim - 48} L 122 ${brim} Z`} fill={item.color} />
        <Path d={`M 80 ${brim - 4} L 120 ${brim - 4}`} stroke={item.accent ?? '#f08a24'} strokeWidth={7} />
        <Rect x={96} y={brim - 9} width={9} height={9} rx={1.5} fill="none" stroke="#e0b84f" strokeWidth={2} />
      </G>
    );
  }
  // Crown
  const y = top + 8;
  return (
    <G>
      <Path
        d={`M 76 ${y} L 76 ${y - 24} L 88 ${y - 12} L 100 ${y - 30} L 112 ${y - 12} L 124 ${y - 24} L 124 ${y} Z`}
        fill={item.color}
        stroke="#b8902f"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Circle cx={100} cy={y - 8} r={3.5} fill="#e04f6a" />
      <Circle cx={86} cy={y - 6} r={2.5} fill="#4f9fe0" />
      <Circle cx={114} cy={y - 6} r={2.5} fill="#4f9fe0" />
    </G>
  );
}

function FaceItem({ item, eyeY }: { item: KennelItem; eyeY: number }) {
  if (item.kind === 'mask') {
    // A masquerade mask across both eyes, with eye holes and a gold trim.
    return (
      <G>
        <Path
          d={`M 66 ${eyeY - 4} Q 70 ${eyeY - 16} 88 ${eyeY - 12} Q 100 ${eyeY - 8} 112 ${eyeY - 12} Q 130 ${eyeY - 16} 134 ${eyeY - 4} Q 130 ${eyeY + 12} 112 ${eyeY + 9} Q 100 ${eyeY + 4} 88 ${eyeY + 9} Q 70 ${eyeY + 12} 66 ${eyeY - 4} Z`}
          fill={item.color}
          stroke={item.accent ?? '#e0b84f'}
          strokeWidth={2}
        />
        <Ellipse cx={84} cy={eyeY} rx={8} ry={5.5} fill="#fff" fillOpacity={0.25} />
        <Ellipse cx={116} cy={eyeY} rx={8} ry={5.5} fill="#fff" fillOpacity={0.25} />
      </G>
    );
  }
  if (item.kind === 'sun') {
    return (
      <G>
        <Rect x={69} y={eyeY - 9} width={26} height={17} rx={6} fill={item.color} />
        <Rect x={105} y={eyeY - 9} width={26} height={17} rx={6} fill={item.color} />
        <Path d={`M 95 ${eyeY - 3} L 105 ${eyeY - 3}`} stroke={item.color} strokeWidth={3} />
        <Path d={`M 74 ${eyeY - 4} L 80 ${eyeY - 4}`} stroke="#fff" strokeWidth={2} opacity={0.6} strokeLinecap="round" />
        <Path d={`M 110 ${eyeY - 4} L 116 ${eyeY - 4}`} stroke="#fff" strokeWidth={2} opacity={0.6} strokeLinecap="round" />
      </G>
    );
  }
  return (
    <G>
      <Circle cx={83} cy={eyeY} r={11} stroke={item.color} strokeWidth={3} fill="#fff" fillOpacity={0.12} />
      <Circle cx={117} cy={eyeY} r={11} stroke={item.color} strokeWidth={3} fill="#fff" fillOpacity={0.12} />
      <Path d={`M 94 ${eyeY - 2} L 106 ${eyeY - 2}`} stroke={item.color} strokeWidth={3} />
    </G>
  );
}

// An outfit on the body (0156). Sized from the breed's own body, so one
// drawing fits the hound and every breed: the chest and belly, sleeves
// over the tops of the front legs, and each item's own details.
function BodyItem({ item, g }: { item: KennelItem; g: Geometry }) {
  const { bodyRx, bodyRy, bodyCy, neckY } = g;
  const c = item.color;
  const a = item.accent ?? '#ffffff';
  const top = bodyCy - bodyRy * 0.9;
  const hem = bodyCy + bodyRy * 0.62;
  const torso = `M ${100 - bodyRx * 0.86} ${hem} Q ${100 - bodyRx * 1.02} ${bodyCy - bodyRy * 0.1} ${100 - bodyRx * 0.62} ${top + 4} Q 100 ${top - 10} ${100 + bodyRx * 0.62} ${top + 4} Q ${100 + bodyRx * 1.02} ${bodyCy - bodyRy * 0.1} ${100 + bodyRx * 0.86} ${hem} Q 100 ${hem + 10} ${100 - bodyRx * 0.86} ${hem} Z`;
  const sleeves = (color: string, cuff?: string) => (
    <>
      {[70, 110].map((x) => (
        <G key={x}>
          <Rect x={x - 1} y={bodyCy + bodyRy * 0.3} width={22} height={bodyRy * 0.36} rx={9} fill={color} />
          {cuff && <Rect x={x - 1} y={bodyCy + bodyRy * 0.56} width={22} height={7} rx={3.5} fill={cuff} />}
        </G>
      ))}
    </>
  );

  if (item.kind === 'cape') {
    // Flaring out behind both sides from a clasp at the neck.
    return (
      <G>
        <Path d={`M 100 ${neckY + 6} L ${100 - bodyRx * 1.18} ${hem + 8} Q ${100 - bodyRx * 0.9} ${hem - 6} ${100 - bodyRx * 0.55} ${hem + 2} Z`} fill={c} />
        <Path d={`M 100 ${neckY + 6} L ${100 + bodyRx * 1.18} ${hem + 8} Q ${100 + bodyRx * 0.9} ${hem - 6} ${100 + bodyRx * 0.55} ${hem + 2} Z`} fill={c} />
        <Path d={`M ${100 - 16} ${neckY + 6} Q 100 ${neckY + 16} ${100 + 16} ${neckY + 6}`} stroke={c} strokeWidth={7} fill="none" strokeLinecap="round" />
        <Circle cx={100} cy={neckY + 12} r={7} fill={a} stroke="#b8902f" strokeWidth={1.5} />
      </G>
    );
  }

  if (item.kind === 'belt') {
    // The Title Bout belt: a gold strap round the middle, the big plate in
    // front with an H, a red and a blue stone either side.
    const y = bodyCy + bodyRy * 0.12;
    const w = bodyRx * 1.02;
    return (
      <G>
        <Rect x={100 - w} y={y - 10} width={2 * w} height={20} rx={6} fill={c} stroke={a} strokeWidth={1.8} />
        <Rect x={100 - w} y={y - 6} width={2 * w} height={2.5} fill={a} opacity={0.5} />
        <Rect x={100 - w} y={y + 4} width={2 * w} height={2.5} fill={a} opacity={0.5} />
        <Circle cx={100 - w * 0.62} cy={y} r={4.2} fill="#e05b5b" stroke={a} strokeWidth={1.2} />
        <Circle cx={100 + w * 0.62} cy={y} r={4.2} fill="#4f7be0" stroke={a} strokeWidth={1.2} />
        <Circle cx={100} cy={y} r={14} fill="#fff3c4" stroke={a} strokeWidth={2.2} />
        <Circle cx={100} cy={y} r={9.5} fill={c} stroke={a} strokeWidth={1.2} />
        <Path d={`M ${96.5} ${y - 4.5} L ${96.5} ${y + 4.5} M ${103.5} ${y - 4.5} L ${103.5} ${y + 4.5} M ${96.5} ${y} L ${103.5} ${y}`} stroke="#7a5a0a" strokeWidth={1.8} strokeLinecap="round" />
      </G>
    );
  }

  if (item.kind === 'tutu') {
    // Layered net skirt round the middle, a band on top.
    const y = bodyCy + bodyRy * 0.28;
    const frill = (w: number, dy: number, fill: string) => {
      let d = `M ${100 - w} ${y + dy}`;
      const n = 9;
      for (let i = 0; i < n; i++) {
        const x0 = 100 - w + (2 * w * i) / n;
        const x1 = 100 - w + (2 * w * (i + 1)) / n;
        d += ` Q ${(x0 + x1) / 2} ${y + dy + 22} ${x1} ${y + dy}`;
      }
      return <Path d={`${d} L ${100 + w * 0.8} ${y + dy - 8} L ${100 - w * 0.8} ${y + dy - 8} Z`} fill={fill} />;
    };
    return (
      <G>
        {frill(bodyRx * 1.12, 6, c)}
        {frill(bodyRx * 0.98, 0, a)}
        <Rect x={100 - bodyRx * 0.82} y={y - 12} width={bodyRx * 1.64} height={10} rx={5} fill={c} />
      </G>
    );
  }

  if (item.kind === 'tux') {
    return (
      <G>
        <Path d={torso} fill={c} />
        {/* White shirt front between the lapels, and buttons. */}
        <Path d={`M ${100 - 15} ${top + 2} L 100 ${hem - 6} L ${100 + 15} ${top + 2} Z`} fill={a} />
        <Path d={`M ${100 - 15} ${top + 2} L ${100 - 4} ${top + 34} L ${100 - 26} ${top + 10} Z`} fill="#2e3245" />
        <Path d={`M ${100 + 15} ${top + 2} L ${100 + 4} ${top + 34} L ${100 + 26} ${top + 10} Z`} fill="#2e3245" />
        <Circle cx={100} cy={top + 30} r={2.5} fill="#1f2230" />
        <Circle cx={100} cy={top + 42} r={2.5} fill="#1f2230" />
        {sleeves(c, a)}
        {/* Bow tie at the neck. */}
        <Path d={`M 100 ${neckY + 8} L ${100 - 14} ${neckY + 1} L ${100 - 14} ${neckY + 15} Z`} fill="#1f2230" />
        <Path d={`M 100 ${neckY + 8} L ${100 + 14} ${neckY + 1} L ${100 + 14} ${neckY + 15} Z`} fill="#1f2230" />
        <Circle cx={100} cy={neckY + 8} r={3.5} fill="#1f2230" />
      </G>
    );
  }

  if (item.kind === 'trench') {
    return (
      <G>
        <Path d={torso} fill={c} />
        {/* Wide lapels, a belt with a buckle, two rows of buttons. */}
        <Path d={`M ${100 - 22} ${top + 2} L 100 ${top + 30} L ${100 + 22} ${top + 2} L ${100 + 8} ${top} L 100 ${top + 14} L ${100 - 8} ${top} Z`} fill={a} opacity={0.75} />
        <Rect x={100 - bodyRx * 0.92} y={bodyCy + bodyRy * 0.12} width={bodyRx * 1.84} height={9} rx={4} fill={a} />
        <Rect x={100 - 7} y={bodyCy + bodyRy * 0.12 - 2} width={14} height={13} rx={2} fill="none" stroke="#e0b84f" strokeWidth={2.5} />
        {[-10, 10].map((dx) => (
          <G key={dx}>
            <Circle cx={100 + dx} cy={top + 36} r={2.6} fill={a} />
            <Circle cx={100 + dx} cy={bodyCy + bodyRy * 0.42} r={2.6} fill={a} />
          </G>
        ))}
        {sleeves(c, a)}
      </G>
    );
  }

  if (item.kind === 'raincoat') {
    return (
      <G>
        <Path d={torso} fill={c} />
        <Path d={`M 100 ${top + 2} L 100 ${hem + 4}`} stroke={a} strokeWidth={2} />
        {[0.18, 0.4, 0.62].map((f) => (
          <Rect key={f} x={100 - 9} y={top + (hem - top) * f} width={7} height={4} rx={2} fill={a} />
        ))}
        <Path d={`M ${100 - 24} ${top + 4} Q 100 ${top + 20} ${100 + 24} ${top + 4}`} stroke={a} strokeWidth={4} fill="none" strokeLinecap="round" />
        {sleeves(c, a)}
      </G>
    );
  }

  if (item.kind === 'puffer') {
    // A sleeveless vest in quilted bands.
    const bands = 4;
    return (
      <G>
        <Path d={torso} fill={c} />
        {Array.from({ length: bands - 1 }, (_, i) => {
          const y = top + ((hem - top) * (i + 1)) / bands;
          return <Path key={i} d={`M ${100 - bodyRx * 0.92} ${y} Q 100 ${y + 6} ${100 + bodyRx * 0.92} ${y}`} stroke={a} strokeWidth={2.5} fill="none" />;
        })}
        <Path d={`M 100 ${top + 2} L 100 ${hem + 4}`} stroke={a} strokeWidth={2.5} />
      </G>
    );
  }

  if (item.kind === 'hoodie') {
    return (
      <G>
        {/* The hood, down, round the back of the neck. */}
        <Path d={`M ${100 - 34} ${neckY + 4} Q 100 ${neckY - 10} ${100 + 34} ${neckY + 4} Q 100 ${neckY + 22} ${100 - 34} ${neckY + 4} Z`} fill={c} />
        <Path d={torso} fill={c} />
        <Path d={`M ${100 - 22} ${bodyCy + bodyRy * 0.2} L ${100 + 22} ${bodyCy + bodyRy * 0.2} L ${100 + 18} ${hem - 4} L ${100 - 18} ${hem - 4} Z`} fill="#000" opacity={0.12} />
        <Path d={`M ${100 - 6} ${neckY + 12} L ${100 - 8} ${top + 32} M ${100 + 6} ${neckY + 12} L ${100 + 8} ${top + 32}`} stroke={a} strokeWidth={2.5} strokeLinecap="round" />
        {sleeves(c, '#000000')}
      </G>
    );
  }

  // Sweater: ribbed hem and neck; the holiday one has a zigzag band and
  // snowflakes.
  const holiday = item.id === 'sweater_holiday';
  return (
    <G>
      <Path d={torso} fill={c} />
      {holiday && (
        <>
          <Path
            d={Array.from({ length: 9 }, (_, i) => {
              const x = 100 - bodyRx * 0.85 + (bodyRx * 1.7 * i) / 8;
              return `${i === 0 ? 'M' : 'L'} ${x} ${bodyCy + (i % 2 ? -6 : 6)}`;
            }).join(' ')}
            stroke={a}
            strokeWidth={5}
            fill="none"
            strokeLinejoin="round"
          />
          {[-0.5, 0, 0.5].map((f) => (
            <G key={f}>
              <Path d={`M ${100 + bodyRx * f - 6} ${top + 22} L ${100 + bodyRx * f + 6} ${top + 22} M ${100 + bodyRx * f} ${top + 16} L ${100 + bodyRx * f} ${top + 28}`} stroke="#ffffff" strokeWidth={2.5} strokeLinecap="round" />
            </G>
          ))}
        </>
      )}
      <Path d={`M ${100 - bodyRx * 0.86} ${hem - 2} Q 100 ${hem + 8} ${100 + bodyRx * 0.86} ${hem - 2}`} stroke={holiday ? '#ffffff' : a} strokeWidth={6} fill="none" opacity={0.85} />
      <Path d={`M ${100 - 22} ${top + 6} Q 100 ${top + 18} ${100 + 22} ${top + 6}`} stroke={holiday ? '#ffffff' : a} strokeWidth={5} fill="none" strokeLinecap="round" opacity={0.85} />
      {sleeves(c, holiday ? '#ffffff' : a)}
    </G>
  );
}

// Booties or shoes on the front paws (0156), at the same two spots on
// every breed.
function FeetItem({ item }: { item: KennelItem }) {
  const c = item.color;
  return (
    <G>
      {[80, 120].map((x) => {
        if (item.kind === 'rainboots') {
          return (
            <G key={x}>
              <Rect x={x - 12} y={174} width={24} height={22} rx={5} fill={c} />
              <Ellipse cx={x} cy={198} rx={15} ry={8} fill={c} />
              <Rect x={x - 13} y={172} width={26} height={6} rx={3} fill="#c79a16" />
            </G>
          );
        }
        if (item.kind === 'gripboots') {
          // Hound Legends' Grip Boots (0500): laced leather boots on thick,
          // dark lugged soles.
          const sole = item.accent ?? '#3a2c22';
          return (
            <G key={x}>
              <Rect x={x - 12} y={176} width={24} height={20} rx={6} fill={c} />
              <Ellipse cx={x} cy={197} rx={15} ry={7.5} fill={c} />
              <Rect x={x - 13} y={174} width={26} height={5} rx={2.5} fill={sole} opacity={0.55} />
              <Path d={`M ${x - 5} ${181} L ${x + 5} ${184} M ${x + 5} ${181} L ${x - 5} ${184} M ${x - 5} ${187} L ${x + 5} ${190} M ${x + 5} ${187} L ${x - 5} ${190}`} stroke="#e8d6b8" strokeWidth={1.6} strokeLinecap="round" />
              <Path
                d={`M ${x - 16} ${200} L ${x - 12} ${205} L ${x - 8} ${200} L ${x - 4} ${205} L ${x} ${200} L ${x + 4} ${205} L ${x + 8} ${200} L ${x + 12} ${205} L ${x + 16} ${200} L ${x + 16} ${199} Q ${x} ${203} ${x - 16} ${199} Z`}
                fill={sole}
              />
            </G>
          );
        }
        if (item.kind === 'sneakers') {
          return (
            <G key={x}>
              <Ellipse cx={x} cy={197} rx={15} ry={8.5} fill={c} />
              <Rect x={x - 15} y={199} width={30} height={5} rx={2.5} fill={item.id === 'feet_gold' ? '#b8902f' : '#d9dbe3'} />
              <Path d={`M ${x - 9} ${195} L ${x + 9} ${192}`} stroke={item.accent ?? '#4f7fd0'} strokeWidth={3} strokeLinecap="round" />
              {item.id === 'feet_gold' && <Ellipse cx={x - 6} cy={193} rx={3.5} ry={1.8} fill="#fff3c4" />}
            </G>
          );
        }
        // Booties: a soft boot with a cuff.
        return (
          <G key={x}>
            <Ellipse cx={x} cy={197} rx={14.5} ry={8.5} fill={c} />
            <Rect x={x - 11} y={184} width={22} height={13} rx={6} fill={c} />
            <Rect x={x - 12} y={182} width={24} height={6} rx={3} fill="#ffffff" opacity={0.85} />
          </G>
        );
      })}
    </G>
  );
}
