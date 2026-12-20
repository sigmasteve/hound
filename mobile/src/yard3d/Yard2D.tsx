import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { GUEST_AT, SKY, YardScene, yardFocusPoint, type YardHound } from '../kennel/YardArt';
import type { Yard } from '../kennel/yardApi';
import type { Box } from './yardLabels';
import type { LabelKey, YardFacts, YardKey, YardTime } from './yardWorld';

// Today's yard in 2D (0447; Steve's daughter, Dec 2026: "Can there be a way to
// switch between 2D and 3d view for it? I like the 2D a lot and would want to
// have that version as my main view of that screen"; the mock-up "Today: the
// yard in 2D" and the side-by-side video she liked). The Kennel's own yard
// (YardScene: the house, what's in the yard, the garden, your hound in its
// look, a friend's dog over for a pair streak) with the yard's other things
// drawn into it in the same flat style: the Move board on the fence, the hoop
// over the driveway, the rivalry's flag, the Breathless heart, the running
// shoes, the stick and the bone pile.
//
// It stands in for the 3D world behind the same surface (pick, screenOf,
// keepOut ...), so TodayYard's labels, taps and action work the same for both.
// The scene is always the Estate's view (the whole lot), drawn wider than the
// card so its sides crop, and sits on the bottom, with the sky above it for
// the glass bar.

// What TodayYard asks of the yard it draws, 3D or 2D.
export interface YardSurface {
  moving(): boolean;
  pouring(): boolean;
  pour(): void;
  focus(key: YardKey | null): void;
  pick(x: number, y: number): YardKey | null;
  screenOf(key: LabelKey): { x: number; y: number } | null;
  keepOut(): Box[];
}

export interface Yard2DProps {
  w: number;
  h: number;
  facts: YardFacts;
  // The Kennel's yard and hound (null until read: the free house and bowl).
  yard: Yard | null;
  hound: YardHound | null;
  // The friend's first name for the dog that's over (a pair streak).
  guestName: string | null;
  onWorld: (s: YardSurface | null) => void;
}

// The yard's things are drawn on a frame 358 wide over the Estate's view (the
// scene's own pixels at 358 wide; y from 251 at the scene's top), which is
// where the mock-up drew them. In the Kennel's world that's x × S and
// (y − 251) × S − 105.
const FW = 358;
const FTOP = 251;
const S = 540 / FW;
const ESTATE_TOP = 300 - 540 * 0.75;
// How much wider than the card the scene is drawn.
const WIDER = 1.285;
// The sky above the scene, deeper at the top.
const DEEP: Record<YardTime, string> = { day: '#5d9fe0', evening: '#2b2f66', night: '#0b0e26' };
const HOUND_W = 124;

// The frame for a card w × h: where the scene goes and how a frame point
// lands on the card.
export function frame2D(w: number, h: number) {
  const sw = w * WIDER;
  const sh = sw * 0.75;
  const left = (w - sw) / 2;
  const top = h - sh;
  const q = sw / FW;
  const at = (x: number, y: number) => ({ x: left + x * q, y: top + (y - FTOP) * q });
  const box = (x0: number, y0: number, x1: number, y1: number): Box => {
    const a = at(x0, y0);
    const b = at(x1, y1);
    return { left: a.x, top: a.y, w: b.x - a.x, h: b.y - a.y };
  };
  return { sw, sh, left, top, q, at, box };
}

// The Kennel's yard as Today draws it: the whole lot, its trophies as many as
// it has room for, and the free house and bowl where none is placed (the bowl
// holds today's water).
export function todayYard(y: Yard | null): Yard {
  const base: Yard = y ?? { size: 0, spots: {}, trophies: [], shown: [], pawprints: 0, visitors: [], guest: null, mine: null, porch: null, tricks: [], room: [] };
  return {
    ...base,
    size: 4,
    shown: base.shown.slice(0, base.size + 1),
    pawprints: 0,
    guest: null,
    spots: { ...base.spots, house: base.spots.house ?? 'house_classic', bowl: base.spots.bowl ?? 'bowl_classic' },
  };
}

export function Yard2D({ w, h, facts, yard, hound, guestName, onWorld }: Yard2DProps) {
  const f = useMemo(() => frame2D(w, h), [w, h]);
  const shown = useMemo(() => todayYard(yard), [yard]);
  const dog: YardHound = hound ?? { name: facts.name, rank: 'pup', mood: 'happy' };
  const mood = dog.mood;
  const time = facts.time;

  // Where everything is on the card, for taps and labels.
  const places = useMemo(() => {
    const k = f.sw / 540;
    const houndW = HOUND_W * k;
    const hp = yardFocusPoint(shown, f.sw, 'hound', mood, time);
    const houndAt = { x: f.left + hp.x, y: f.top + hp.y };
    const gx = f.left + GUEST_AT.x * k;
    const gFeet = f.top + (GUEST_AT.y - ESTATE_TOP) * k;
    const gTop = gFeet - houndW * 1.18;
    const boxes: [YardKey, Box][] = [];
    if (facts.stick) boxes.push(['stick', f.box(74, 488, 118, 512)]);
    if (facts.pile) boxes.push(['pile', f.box(256, 494, 298, 516)]);
    if (facts.toys) boxes.push(['toys', f.box(160, 492, 194, 518)]);
    if (facts.heart != null) boxes.push(['heart', f.box(48, 452, 76, 500)]);
    if (facts.train) boxes.push(['train', f.box(262, 458, 302, 492)]);
    boxes.push(['water', f.box(214, 486, 244, 506)]);
    if (facts.pair && time !== 'night') boxes.push(['pair', { left: gx - houndW / 2, top: gTop, w: houndW, h: houndW * 1.18 }]);
    boxes.push(['hound', { left: houndAt.x - houndW / 2, top: houndAt.y - 10, w: houndW, h: houndW * 1.1 }]);
    boxes.push(['hound', f.box(84, 400, 150, 470)]);
    boxes.push(['games', f.box(274, 300, 316, 440)]);
    boxes.push(['games', f.box(250, 434, 330, 520)]);
    boxes.push(['board', f.box(224, 348, 300, 436)]);
    if (facts.team) boxes.push(['team', f.box(44, 326, 82, 436)]);
    const anchors: Partial<Record<LabelKey, { x: number; y: number }>> = {
      board: f.at(256, 348),
      games: f.at(295, 302),
      hound: f.at(116, 404),
      water: f.at(229, 490),
      ...(facts.pair && time !== 'night' ? { pair: { x: gx, y: gTop + 6 } } : {}),
      ...(facts.train ? { train: f.at(282, 490) } : {}),
      ...(facts.heart != null ? { heart: f.at(62, 455) } : {}),
      ...(facts.team ? { team: f.at(64, 328) } : {}),
    };
    // What no label may cover: the scoreboard, the house's name, the bowl,
    // your hound, the shoes, the heart, the friend's dog.
    const keep: Box[] = [f.box(226, 350, 298, 384), f.box(90, 420, 142, 450), f.box(216, 488, 242, 504)];
    // Your hound where its mood puts it (it wanders a little from there).
    keep.push({ left: houndAt.x - houndW * 0.4, top: houndAt.y, w: houndW * 0.8, h: houndW * 0.9 });
    if (facts.train) keep.push(f.box(264, 460, 300, 490));
    if (facts.heart != null) keep.push(f.box(50, 455, 74, 480));
    if (facts.pair && time !== 'night') keep.push({ left: gx - houndW / 2, top: gTop + houndW * 0.2, w: houndW, h: houndW * 0.9 });
    return { boxes, anchors, keep };
  }, [f, shown, mood, time, facts.stick, facts.pile, facts.toys, facts.heart, facts.train, facts.pair, facts.team]);

  useEffect(() => {
    const surface: YardSurface = {
      moving: () => false,
      pouring: () => false,
      // The bowl fills as the water's added: nothing to fly to.
      pour: () => {},
      focus: () => {},
      pick: (x, y) => {
        const pad = 6;
        for (const [key, b] of places.boxes) {
          if (x >= b.left - pad && x <= b.left + b.w + pad && y >= b.top - pad && y <= b.top + b.h + pad) return key;
        }
        return null;
      },
      screenOf: (key) => places.anchors[key] ?? null,
      keepOut: () => places.keep,
    };
    onWorld(surface);
    return () => onWorld(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places]);

  const extra = (
    <G transform={`translate(0 ${ESTATE_TOP}) scale(${S}) translate(0 ${-FTOP})`}>
      <YardThings facts={facts} />
    </G>
  );

  return (
    <View style={{ width: w, height: h, overflow: 'hidden' }} pointerEvents="none">
      <Svg width={w} height={Math.max(1, f.top + 4)} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Defs>
          <LinearGradient id="yard2dSky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={DEEP[time]} />
            <Stop offset="1" stopColor={SKY[time][0]} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={w} height={f.top + 4} fill="url(#yard2dSky)" />
      </Svg>
      <View style={{ position: 'absolute', left: f.left, top: f.top }}>
        <YardScene
          yard={shown}
          hound={dog}
          width={f.sw}
          time={time}
          water={facts.water ?? null}
          garden={facts.garden ?? null}
          guest={facts.pair && guestName ? { hound: { name: guestName, rank: 'pup', mood: 'happy' }, label: guestName } : null}
          extra={extra}
        />
      </View>
    </View>
  );
}

const INK = '#2b1d14';

// The yard's things, on the 358-wide frame.
function YardThings({ facts }: { facts: YardFacts }) {
  const score = facts.place && facts.people ? `${facts.place}/${facts.people}` : '–';
  const heart = facts.heart == null ? null : Math.max(0, Math.min(1, facts.heart));
  return (
    <G>
      <Defs>
        <RadialGradient id="yard2dGlow">
          <Stop offset="0" stopColor="#ffd25a" stopOpacity={0.75} />
          <Stop offset="1" stopColor="#ffd25a" stopOpacity={0} />
        </RadialGradient>
        <ClipPath id="yard2dHeart">
          <Path d="M52 478 C42 470 40 460 47 457 C50 456 52 458 52 460 C52 458 54 456 57 457 C64 460 62 470 52 478 Z" />
        </ClipPath>
      </Defs>
      {/* The driveway and the hoop: Your games. The ball glows with turns. */}
      <Path d="M286 434 L330 434 L330 520 L250 520 Z" fill="#c9c4bb" stroke={INK} strokeWidth={1.5} />
      <Path d="M282 458 L330 458 M272 484 L330 484" stroke="#a9a397" strokeWidth={1} />
      <Rect x={294} y={318} width={5} height={120} fill="#5b6470" stroke={INK} strokeWidth={1.5} />
      <Rect x={278} y={304} width={34} height={26} rx={3} fill="#fff" stroke={INK} strokeWidth={1.5} />
      <Rect x={288} y={313} width={14} height={10} fill="none" stroke="#e4572e" strokeWidth={2} />
      <Ellipse cx={295} cy={333} rx={8} ry={3} fill="none" stroke="#e4572e" strokeWidth={2.5} />
      <Path d="M287 334 L290 344 L300 344 L303 334" fill="none" stroke="#fff" strokeWidth={1.2} />
      {facts.turns > 0 && <Ellipse cx={292} cy={428} rx={14} ry={12} fill="url(#yard2dGlow)" />}
      <Circle cx={292} cy={428} r={6} fill="#e8812d" stroke={INK} strokeWidth={1.5} />
      <Path d="M286 428 H298 M292 422 V434" stroke={INK} strokeWidth={1} />
      {/* The Move board on the fence, your place on it, the league's pennant. */}
      <Rect x={238} y={380} width={4} height={56} fill="#4a3a2c" stroke={INK} strokeWidth={1.2} />
      <Rect x={270} y={380} width={4} height={40} fill="#4a3a2c" stroke={INK} strokeWidth={1.2} />
      <Rect x={228} y={352} width={56} height={30} rx={4} fill="#1b1c22" stroke={INK} strokeWidth={2} />
      <SvgText x={256} y={361} fill="#ffd25a" fontFamily="monospace" fontSize={5.5} textAnchor="middle">
        MOVE BOARD
      </SvgText>
      <SvgText x={256} y={377} fill="#ffd25a" fontFamily="monospace" fontWeight="bold" fontSize={score.length > 5 ? (13 * 5) / score.length : 13} textAnchor="middle">
        {score}
      </SvgText>
      <Path d="M284 354 L296 358 L284 362 Z" fill={facts.pennant ?? '#d9a441'} stroke={INK} strokeWidth={1} />
      {/* A rivalry: the flag in your side's colour. */}
      {facts.team ? (
        <G>
          <Rect x={50} y={330} width={3} height={104} fill="#d7d7d7" stroke={INK} strokeWidth={1} />
          <Path d="M53 333 Q66 328 78 335 Q66 342 53 341 Z" fill={facts.team} stroke={INK} strokeWidth={1.2} />
        </G>
      ) : null}
      {/* Breathless minutes: a heart on a stake that fills from the bottom. */}
      {heart != null ? (
        <G opacity={0.9} transform="translate(10 0)">
          <Rect x={51} y={476} width={2.5} height={22} fill="#7a5a3a" />
          <Path d="M52 478 C42 470 40 460 47 457 C50 456 52 458 52 460 C52 458 54 456 57 457 C64 460 62 470 52 478 Z" fill="#fff" />
          <Rect x={40} y={478 - heart * 22} width={24} height={heart * 22} fill="#e0245e" clipPath="url(#yard2dHeart)" />
          <Path d="M52 478 C42 470 40 460 47 457 C50 456 52 458 52 460 C52 458 54 456 57 457 C64 460 62 470 52 478 Z" fill="none" stroke={INK} strokeWidth={1.3} />
        </G>
      ) : null}
      {/* The stick (Fetch Trail) and the bone pile (Bone Pile), with a glow
          while their day's Bones wait. */}
      {facts.stick ? (
        <G transform="translate(8 0)">
          {facts.stick.glow && <Ellipse cx={88} cy={505} rx={26} ry={6} fill="url(#yard2dGlow)" />}
          <Path d="M70 506 L106 500" stroke="#7a5230" strokeWidth={5} strokeLinecap="round" />
          <Path d="M94 502 L100 494" stroke="#7a5230" strokeWidth={2.5} strokeLinecap="round" />
        </G>
      ) : null}
      {facts.pile ? (
        <G>
          {facts.pile.glow && <Ellipse cx={277} cy={508} rx={24} ry={7} fill="url(#yard2dGlow)" />}
          {[
            [268, 509, -8],
            [286, 508, 12],
            [277, 502, -20],
          ].map(([x, y, r], i) => (
            <G key={i} transform={`translate(${x} ${y}) rotate(${r})`} fill="#f3e6c8" stroke={INK} strokeWidth={1}>
              <Rect x={-8} y={-2} width={16} height={4} />
              <Circle cx={-8} cy={-2.5} r={2.6} />
              <Circle cx={-8} cy={2.5} r={2.6} />
              <Circle cx={8} cy={-2.5} r={2.6} />
              <Circle cx={8} cy={2.5} r={2.6} />
            </G>
          ))}
        </G>
      ) : null}
      {/* Pup Up's toy box (0449): a crate with a ball, a frisbee and a bone. */}
      {facts.toys ? (
        <G>
          {facts.toys.glow && <Ellipse cx={177} cy={514} rx={22} ry={6} fill="url(#yard2dGlow)" />}
          <Circle cx={170} cy={499} r={5} fill="#d1423a" stroke={INK} strokeWidth={1} />
          <Ellipse cx={184} cy={498} rx={7} ry={3} fill="#6b5fd6" stroke={INK} strokeWidth={1} transform="rotate(-20 184 498)" />
          <Rect x={163} y={502} width={28} height={14} rx={1.5} fill="#a8743f" stroke={INK} strokeWidth={1.2} />
          <Path d="M163 509 H191" stroke="#7a5230" strokeWidth={1} />
        </G>
      ) : null}
      {/* Training: running shoes on the driveway. */}
      {facts.train ? (
        <G stroke={INK} strokeWidth={1.2}>
          <Path d="M266 470 q0 -9 9 -9 l5 3 q6 2 9 6 v4 h-23 z" fill="#ff6b3d" />
          <Rect x={266} y={473} width={23} height={3} fill="#fff" />
          <Path d="M276 482 q0 -9 9 -9 l5 3 q6 2 9 6 v4 h-23 z" fill="#ff6b3d" />
          <Rect x={276} y={485} width={23} height={3} fill="#fff" />
        </G>
      ) : null}
    </G>
  );
}
