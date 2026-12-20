import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { GUEST_AT, SKY, YardScene, yardFocusPoint, type YardHound } from '../kennel/YardArt';
import type { Yard } from '../kennel/yardApi';
import type { Box } from './yardLabels';
import { signLines, type YardProp } from './yardGlobals';
import type { LabelKey, YardFacts, YardKey, YardTime } from './yardWorld';

// Today's yard in 2D (0447; Steve's daughter, Dec 2026: "Can there be a way to
// switch between 2D and 3d view for it? I like the 2D a lot and would want to
// have that version as my main view of that screen"; the mock-up "Today: the
// yard in 2D" and the side-by-side video she liked). The Kennel's own yard
// (YardScene: the house, what's in the yard, the garden, your hound in its
// look, a friend's dog over for a pair streak) with the yard's other things
// drawn into it in the same flat style: the Move board on the fence, the hoop
// over the driveway, the rivalry's flag, the Breathless heart, the running
// shoes, the stick and the bone pile, and the featured Global's prop at the
// near end of the driveway (0448).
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
    if (facts.heart != null) boxes.push(['heart', f.box(48, 452, 76, 500)]);
    if (facts.train) boxes.push(['train', f.box(262, 458, 302, 492)]);
    if (facts.global) boxes.push(['global', f.box(300, 484, 330, 520)]);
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
      ...(facts.global ? { global: f.at(315, 486) } : {}),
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
    if (facts.global) keep.push(f.box(302, 488, 328, 518));
    if (facts.pair && time !== 'night') keep.push({ left: gx - houndW / 2, top: gTop + houndW * 0.2, w: houndW, h: houndW * 0.9 });
    return { boxes, anchors, keep };
  }, [f, shown, mood, time, facts.stick, facts.pile, facts.heart, facts.train, facts.pair, facts.team, facts.global]);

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
        <RadialGradient id="yard2dGlobal">
          <Stop offset="0" stopColor="#b49cff" stopOpacity={0.8} />
          <Stop offset="1" stopColor="#b49cff" stopOpacity={0} />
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
      {/* Training: running shoes on the driveway. */}
      {facts.train ? (
        <G stroke={INK} strokeWidth={1.2}>
          <Path d="M266 470 q0 -9 9 -9 l5 3 q6 2 9 6 v4 h-23 z" fill="#ff6b3d" />
          <Rect x={266} y={473} width={23} height={3} fill="#fff" />
          <Path d="M276 482 q0 -9 9 -9 l5 3 q6 2 9 6 v4 h-23 z" fill="#ff6b3d" />
          <Rect x={276} y={485} width={23} height={3} fill="#fff" />
        </G>
      ) : null}
      {/* The featured Global at the near end of the driveway (0448), glowing
          while it's new to you. */}
      {facts.global ? <GlobalProp2D prop={facts.global.prop} name={facts.global.name} glow={facts.global.glow} /> : null}
    </G>
  );
}

// The Global's prop, drawn flat beside the bone pile: a garden globe, a
// putting green, a ball cart or a yard sign (the 3D yard's globalProps.ts).
function GlobalProp2D({ prop, name, glow }: { prop: YardProp; name: string; glow: boolean }) {
  return (
    <G>
      {glow && <Ellipse cx={315} cy={512} rx={18} ry={7} fill="url(#yard2dGlobal)" />}
      {prop === 'globe' ? (
        <G stroke={INK} strokeWidth={1.1}>
          <Path d="M310 516 L320 516 L318 504 L312 504 Z" fill="#cfc8bb" />
          <Circle cx={315} cy={496} r={8} fill="#3d8fd6" />
          <Path d="M310 491 q3 3 2 6 q-2 2 0 5 M316 489 q4 2 3 6 q3 3 1 7" fill="#58b368" strokeWidth={0.8} />
          <Path d="M306 500 A10 10 0 0 0 324 492" fill="none" stroke="#c9a24a" strokeWidth={1.6} />
        </G>
      ) : prop === 'green' ? (
        <G stroke={INK} strokeWidth={1.1}>
          <Ellipse cx={315} cy={511} rx={13} ry={5} fill="#5fbf5a" />
          <Ellipse cx={319} cy={511} rx={2} ry={0.9} fill={INK} strokeWidth={0} />
          <Path d="M319 511 V492" strokeWidth={1} />
          <Path d="M319 492 L327 495 L319 498 Z" fill="#ffd23c" strokeWidth={0.8} />
          <Circle cx={309} cy={510} r={1.4} fill="#fff" strokeWidth={0.6} />
        </G>
      ) : prop === 'cart' ? (
        <G stroke={INK} strokeWidth={1.1}>
          <Path d="M304 500 L326 500 L324 512 L306 512 Z" fill="#d9dde3" />
          <Path d="M309 500 V512 M315 500 V512 M321 500 V512" stroke="#8d949e" strokeWidth={0.7} />
          <Circle cx={310} cy={497} r={4} fill="#e8812d" />
          <Circle cx={318} cy={497} r={4} fill="#fff" />
          <Ellipse cx={323} cy={498} rx={4} ry={2.5} fill="#8a4b25" />
          <Circle cx={308} cy={515} r={2} fill="#333" />
          <Circle cx={322} cy={515} r={2} fill="#333" />
        </G>
      ) : (
        <G stroke={INK} strokeWidth={1.1}>
          <Path d="M309 504 V517 M321 504 V517" stroke="#7a5a3a" strokeWidth={2} />
          <Rect x={302} y={489} width={26} height={16} rx={2} fill="#fffaf0" />
          <Rect x={302} y={489} width={26} height={4} fill="#7a5cc7" strokeWidth={0} />
          {signLines(name).map((line, i, all) => (
            <SvgText key={i} x={315} y={all.length === 1 ? 501 : 498.5 + i * 5} fill={INK} stroke="none" fontSize={Math.min(all.length === 1 ? 5 : 4.2, 44 / Math.max(4, line.length))} fontWeight="bold" textAnchor="middle">
              {line}
            </SvgText>
          ))}
        </G>
      )}
    </G>
  );
}
