import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { SKY, YardScene, yardFocusPoint, yardLawn, yardSeason, type YardHound } from '../kennel/YardArt';
import { HoundArt } from '../kennel/HoundArt';
import { signLines, type YardProp } from './yardGlobals';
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
// shoes, the stick, the bone pile and the featured Global.
//
// It stands in for the 3D world behind the same surface (pick, screenOf,
// keepOut ...), so TodayYard's labels, taps and action work the same for both.

// What TodayYard asks of the yard it draws, 3D or 2D.
export interface YardSurface {
  moving(): boolean;
  pouring(): boolean;
  pour(): void;
  focus(key: YardKey | null): void;
  pick(x: number, y: number): YardKey | null;
  screenOf(key: LabelKey): { x: number; y: number } | null;
  // Where a thing's front foot is, for a label that goes under it (optional).
  footOf?(key: LabelKey): { x: number; y: number } | null;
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

// The layout (Steve, Dec 2026, his phone's 2D yard: "Overlapping images",
// "Crowded screens"; the first one had the sky over half the card and every
// Today thing wedged in among the Kennel's). The card is tall and the
// Kennel's yard is wide, so the picture is two parts, nothing over anything:
// the Kennel's yard across the middle (its house, garden, trophies, bowl and
// your hound, as the Kennel has them), and in front of it more lawn, where
// Today's own things stand apart: the rivalry's flag and the Breathless heart
// at the left, your friend's dog, the Move Board, the stick and the bone pile,
// and the driveway on the right with the shoes, the featured Global and the
// hoop. The front lawn is laid out on a frame FW wide (u to a point) and as
// deep as the lawn (Hx); things keep their size and spread with the depth.
const FW = 362;
// How much wider than the card the Kennel's yard is drawn (its sides crop).
const WIDER = 1;
const WORLD_W = 540;
const WORLD_TOP = -105;
const WORLD_H = 405;
// The Kennel fence's top, in its world.
const FENCE_TOP = 122;
// The front lawn's depth the layout is drawn for (a tall phone's).
const LAWN = 270;
// The sky above the Kennel's yard, deeper at the top.
const DEEP: Record<YardTime, string> = { day: '#5d9fe0', evening: '#2b2f66', night: '#0b0e26' };
const HOUND_W = 124;
// The Kennel's things Today leaves out, so the middle isn't crowded: the toy,
// what's on the ground, and the bed by day (your hound sleeps on it at night).
const LEAVE_OUT = ['toy', 'ground'] as const;

// The frame for a card w × h: where the Kennel's yard goes, where the front
// lawn starts, and how a point of each lands on the card.
export function frame2D(w: number, h: number) {
  const sw = w * WIDER;
  const k = sw / WORLD_W;
  const left = (w - sw) / 2;
  // The Kennel's fence starts under the glass bar and the 2D · 3D chip; the
  // front lawn is the rest.
  const front = Math.min(h - 120, (130 * w) / FW + (300 - FENCE_TOP) * k);
  const lawn = h - front;
  const top = front - WORLD_H * k;
  // The front lawn's things keep their layout: on a short card they're
  // smaller, centred across.
  const u = Math.min(w / FW, lawn / LAWN);
  const ox = (w - FW * u) / 2;
  const hx = lawn / u;
  // A point of the Kennel's world.
  const world = (x: number, y: number) => ({ x: left + x * k, y: top + (y - WORLD_TOP) * k });
  // A point on the front lawn: x across the frame, y a share of its depth.
  const at = (x: number, fy: number) => ({ x: ox + x * u, y: front + fy * lawn });
  const box = (x0: number, fy0: number, x1: number, fy1: number): Box => {
    const a = at(x0, fy0);
    const b = at(x1, fy1);
    return { left: a.x, top: a.y, w: b.x - a.x, h: b.y - a.y };
  };
  // A box in points around a front-lawn point (sizes don't change with depth).
  const around = (x: number, fy: number, l: number, t: number, r: number, b: number): Box => {
    const a = at(x, fy);
    return { left: a.x - l * u, top: a.y - t * u, w: (l + r) * u, h: (t + b) * u };
  };
  return { u, ox, sw, k, left, top, front, lawn, hx, world, at, box, around };
}

// Where each of Today's things stands on the front lawn: x on the frame, y a
// share of the lawn's depth (its feet).
// Laid out for a lawn LAWN deep (a tall phone) and spread with its depth: the
// friend's dog and the hoop at the back with their labels over them, the
// board a step in front with its label between theirs, and the heart, the
// stick, the bone pile, the running shoes and the featured Global at the
// front, the shoes' chip under them.
const AT = {
  team: { x: 12, y: 150 / 270 },
  heart: { x: 24, y: 254 / 270 },
  pair: { x: 80, y: 145 / 270 },
  board: { x: 182, y: 170 / 270 },
  stick: { x: 70, y: 258 / 270 },
  pile: { x: 122, y: 256 / 270 },
  toys: { x: 162, y: 258 / 270 },
  // The Daily Sniff's paper (0455): by the heart, a row behind the stick.
  paper: { x: 44, y: 214 / 270 },
  // The year's gift (0453), between the shoes and the featured Global.
  gift: { x: 252, y: 260 / 270 },
  train: { x: 204, y: 216 / 270 },
  global: { x: 302, y: 262 / 270 },
  // Hound Legends' signpost (0511): at the back, between the board and the
  // hoop, as the 3D yard has it by the back fence.
  legends: { x: 262, y: 176 / 270 },
  hoop: { x: 348, y: 152 / 270 },
  ball: { x: 330, y: 158 / 270 },
};
// How far the board's top is over its feet.
const BOARD_UP = 70;
const BOARD_W = 78;
const BOARD_H = 50;
const PAIR_W = 84;

// The Kennel's yard as Today draws it: the whole lot, its trophies as many as
// it has room for, the free house and bowl where none is placed (the bowl
// holds today's water), and without the clutter Today leaves out.
export function todayYard(y: Yard | null, time: YardTime): Yard {
  const base: Yard = y ?? { size: 0, spots: {}, trophies: [], shown: [], pawprints: 0, visitors: [], guest: null, mine: null, porch: null, tricks: [], room: [] };
  const spots = { ...base.spots, house: base.spots.house ?? 'house_classic', bowl: base.spots.bowl ?? 'bowl_classic' };
  for (const s of LEAVE_OUT) delete spots[s];
  if (time !== 'night') delete spots.bed;
  return {
    ...base,
    size: 4,
    shown: base.shown.slice(0, base.size + 1),
    pawprints: 0,
    guest: null,
    spots,
  };
}

export function Yard2D({ w, h, facts, yard, hound, guestName, onWorld }: Yard2DProps) {
  const f = useMemo(() => frame2D(w, h), [w, h]);
  const time = facts.time;
  const shown = useMemo(() => todayYard(yard, time), [yard, time]);
  const dog: YardHound = hound ?? { name: facts.name, rank: 'pup', mood: 'happy' };
  const mood = dog.mood;
  const season = yardSeason();
  const showPair = !!facts.pair && time !== 'night';

  // Where everything is on the card, for taps and labels.
  const places = useMemo(() => {
    const houndW = HOUND_W * f.k;
    const hp = yardFocusPoint(shown, f.sw, 'hound', mood, time);
    const houndAt = { x: f.left + hp.x, y: f.top + hp.y };
    const houndBox: Box = { left: houndAt.x - houndW / 2, top: houndAt.y - 10, w: houndW, h: houndW * 1.1 };
    const bowl = f.world(346, 270);
    const house = f.world(175, 212);
    const boxes: [YardKey, Box][] = [];
    // Front first: the front lawn's things, then the Kennel's yard.
    if (facts.stick) boxes.push(['stick', f.around(AT.stick.x, AT.stick.y, 26, 16, 26, 8)]);
    if (facts.pile) boxes.push(['pile', f.around(AT.pile.x, AT.pile.y, 22, 18, 22, 8)]);
    if (facts.toys) boxes.push(['toys', f.around(AT.toys.x, AT.toys.y, 18, 24, 18, 6)]);
    if (facts.paper) boxes.push(['paper', f.around(AT.paper.x, AT.paper.y, 22, 16, 22, 6)]);
    if (facts.legends) boxes.push(['legends', f.around(AT.legends.x, AT.legends.y, 24, 50, 24, 6)]);
    if (facts.gift) boxes.push(['gift', f.around(AT.gift.x, AT.gift.y, 18, 30, 18, 6)]);
    if (facts.global) boxes.push(['global', f.around(AT.global.x, AT.global.y, 20, 40, 20, 6)]);
    if (facts.heart != null) boxes.push(['heart', f.around(AT.heart.x, AT.heart.y, 16, 44, 16, 4)]);
    if (facts.train) boxes.push(['train', f.around(AT.train.x, AT.train.y, 24, 20, 24, 6)]);
    if (showPair) boxes.push(['pair', f.around(AT.pair.x, AT.pair.y, PAIR_W / 2, PAIR_W * 1.1, PAIR_W / 2, 4)]);
    if (facts.team) boxes.push(['team', f.around(AT.team.x, AT.team.y, 8, 96, 30, 4)]);
    boxes.push(['board', f.around(AT.board.x, AT.board.y, BOARD_W / 2 + 4, BOARD_UP + 4, BOARD_W / 2 + 4, 4)]);
    boxes.push(['games', f.around(AT.hoop.x, AT.hoop.y, 44, 108, 14, 10)]);
    boxes.push(['games', { ...f.box(232, 0, FW, 1), w: w }]);
    boxes.push(['water', { left: bowl.x - 18 * f.k, top: bowl.y - 16 * f.k, w: 36 * f.k, h: 22 * f.k }]);
    boxes.push(['hound', houndBox]);
    boxes.push(['hound', { left: house.x - 48 * f.k, top: house.y - 100 * f.k, w: 96 * f.k, h: 100 * f.k }]);
    const top = (x: number, fy: number, up: number) => {
      const a = f.at(x, fy);
      return { x: a.x, y: a.y - up * f.u };
    };
    const anchors: Partial<Record<LabelKey, { x: number; y: number }>> = {
      board: top(AT.board.x, AT.board.y, BOARD_UP),
      games: top(AT.hoop.x - 12, AT.hoop.y, 100),
      hound: { x: house.x, y: house.y - 118 * f.k },
      water: { x: bowl.x, y: bowl.y - 12 * f.k },
      ...(showPair ? { pair: top(AT.pair.x, AT.pair.y, PAIR_W * 1.05) } : {}),
      ...(facts.train ? { train: top(AT.train.x, AT.train.y, 0) } : {}),
      ...(facts.heart != null ? { heart: top(AT.heart.x, AT.heart.y, 42) } : {}),
      ...(facts.team ? { team: top(AT.team.x + 8, AT.team.y, 94) } : {}),
      ...(facts.global ? { global: top(AT.global.x, AT.global.y, 38) } : {}),
      ...(facts.paper ? { paper: top(AT.paper.x, AT.paper.y, 14) } : {}),
    };
    // What no label may cover: every thing in the picture.
    const keep: Box[] = [
      f.around(AT.board.x, AT.board.y, BOARD_W / 2, BOARD_UP, BOARD_W / 2 + 14, 0),
      { left: house.x - 48 * f.k, top: house.y - 110 * f.k, w: 96 * f.k, h: 110 * f.k },
      // The trophies along the fence, the pond and the plants.
      { left: f.world(340, 0).x, top: f.world(0, 150).y, w: 170 * f.k, h: 48 * f.k },
      { left: f.world(470, 0).x, top: f.world(0, 270).y, w: 70 * f.k, h: 30 * f.k },
      { left: bowl.x - 16 * f.k, top: bowl.y - 14 * f.k, w: 32 * f.k, h: 18 * f.k },
      { left: houndAt.x - houndW * 0.4, top: houndAt.y, w: houndW * 0.8, h: houndW * 0.9 },
      f.around(AT.hoop.x, AT.hoop.y, 42, 108, 8, 0),
      f.around(AT.ball.x, AT.ball.y, 10, 18, 10, 2),
    ];
    if (facts.train) keep.push(f.around(AT.train.x, AT.train.y, 22, 16, 22, 0));
    if (facts.team) keep.push(f.around(AT.team.x, AT.team.y, 4, 96, 30, 0));
    if (facts.heart != null) keep.push(f.around(AT.heart.x, AT.heart.y, 12, 40, 12, 0));
    if (showPair) keep.push(f.around(AT.pair.x, AT.pair.y, PAIR_W * 0.4, PAIR_W * 0.95, PAIR_W * 0.4, 0));
    if (facts.global) keep.push(f.around(AT.global.x, AT.global.y, 18, 36, 18, 0));
    if (facts.stick) keep.push(f.around(AT.stick.x, AT.stick.y, 22, 12, 22, 4));
    if (facts.pile) keep.push(f.around(AT.pile.x, AT.pile.y, 18, 14, 18, 4));
    if (facts.toys) keep.push(f.around(AT.toys.x, AT.toys.y, 16, 22, 16, 2));
    if (facts.paper) keep.push(f.around(AT.paper.x, AT.paper.y, 20, 13, 20, 2));
    if (facts.gift) keep.push(f.around(AT.gift.x, AT.gift.y, 15, 28, 15, 2));
    if (facts.legends) keep.push(f.around(AT.legends.x, AT.legends.y, 22, 46, 22, 2));
    return { boxes, anchors, keep };
  }, [f, shown, mood, time, showPair, facts.stick, facts.pile, facts.toys, facts.gift, facts.paper, facts.legends, facts.heart, facts.train, facts.team, facts.global]);

  useEffect(() => {
    const surface: YardSurface = {
      moving: () => false,
      pouring: () => false,
      // The bowl fills as the water's added: nothing to fly to.
      pour: () => {},
      focus: () => {},
      pick: (x, y) => {
        const pad = 4;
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

  const pairAt = f.at(AT.pair.x, AT.pair.y);
  const pw = PAIR_W * f.u;

  return (
    <View style={{ width: w, height: h, overflow: 'hidden' }} pointerEvents="none">
      {f.top > 0 && (
        <Svg width={w} height={f.top + 4} style={{ position: 'absolute', left: 0, top: 0 }}>
          <Defs>
            <LinearGradient id="yard2dSky" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={DEEP[time]} />
              <Stop offset="1" stopColor={SKY[time][0]} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={w} height={f.top + 4} fill="url(#yard2dSky)" />
        </Svg>
      )}
      {/* The front lawn runs on from the Kennel's yard (under its corners too). */}
      <View style={{ position: 'absolute', left: 0, top: f.front - 24, width: w, height: h - f.front + 24, backgroundColor: yardLawn(time, season) }} />
      <View style={{ position: 'absolute', left: f.left, top: f.top }}>
        <YardScene yard={shown} hound={dog} width={f.sw} time={time} season={season} water={facts.water ?? null} garden={facts.garden ?? null} sunInset={52 + (f.sw - w) / 2 / f.k + 6} />
      </View>
      <Svg width={w} height={h - f.front} style={{ position: 'absolute', left: 0, top: f.front }}>
        <G transform={`translate(${f.ox} 0) scale(${f.u})`}>
          <FrontLawn facts={facts} hx={f.hx} time={time} />
        </G>
      </Svg>
      {showPair && guestName ? (
        <View style={{ position: 'absolute', left: pairAt.x - pw / 2, top: pairAt.y - pw * 1.18, width: pw, height: pw * 1.2 }}>
          <HoundArt rank="pup" mood="happy" size={pw} animate={false} />
        </View>
      ) : null}
    </View>
  );
}

const INK = '#2b1d14';


// Today's things on the front lawn, on the frame (FW wide, hx deep).
function FrontLawn({ facts, hx, time }: { facts: YardFacts; hx: number; time: YardTime }) {
  const P = (a: { x: number; y: number }) => ({ x: a.x, y: a.y * hx });
  // Your place (with the count only from 50 people) and, under it, the gap to
  // the next place (rank/boardPlace.ts).
  const score = facts.board ? facts.board.placeOf : '–';
  const scoreLine = facts.board?.line ?? '';
  const heart = facts.heart == null ? null : Math.max(0, Math.min(1, facts.heart));
  const board = P(AT.board);
  const hoop = P(AT.hoop);
  const ball = P(AT.ball);
  const hp = P(AT.heart);
  const st = P(AT.stick);
  const pl = P(AT.pile);
  const ty = P(AT.toys);
  const gf = P(AT.gift);
  const pp = P(AT.paper);
  const tr = P(AT.train);
  const gl = P(AT.global);
  const lg = P(AT.legends);
  const tm = P(AT.team);
  const night = time === 'night';
  const heartPath = (x: number, y: number) =>
    `M${x} ${y} C${x - 13} ${y - 10} ${x - 15} ${y - 24} ${x - 6} ${y - 27} C${x - 2} ${y - 28} ${x} ${y - 25} ${x} ${y - 23} C${x} ${y - 25} ${x + 2} ${y - 28} ${x + 6} ${y - 27} C${x + 15} ${y - 24} ${x + 13} ${y - 10} ${x} ${y} Z`;
  // Board posts and the board itself: its feet on the lawn, the board above.
  const bTop = board.y - BOARD_UP;
  return (
    <G>
      <Defs>
        <RadialGradient id="yard2dGlow">
          <Stop offset="0" stopColor="#ffd25a" stopOpacity={0.75} />
          <Stop offset="1" stopColor="#ffd25a" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="yard2dGlowG">
          <Stop offset="0" stopColor="#b49cff" stopOpacity={0.8} />
          <Stop offset="1" stopColor="#b49cff" stopOpacity={0} />
        </RadialGradient>
        {heart != null && (
          <ClipPath id="yard2dHeart">
            <Path d={heartPath(hp.x, hp.y - 14)} />
          </ClipPath>
        )}
      </Defs>
      {/* The driveway: Your games, the shoes and the featured Global on it. */}
      <Path d={`M262 0 L${FW + 400} 0 L${FW + 400} ${hx} L222 ${hx} Z`} fill={night ? '#6f6c74' : '#cdc8bf'} />
      <Path d={`M262 0 L222 ${hx}`} stroke={INK} strokeWidth={1.5} opacity={0.6} />
      <Path d={`M${252} ${hx * 0.3} L${FW + 400} ${hx * 0.3} M${238} ${hx * 0.66} L${FW + 400} ${hx * 0.66}`} stroke={night ? '#5d5a62' : '#aea89d'} strokeWidth={1} />
      {/* The hoop at the driveway's end, the ball at its foot. */}
      <Rect x={hoop.x - 2.5} y={hoop.y - 96} width={5} height={96} fill="#5b6470" stroke={INK} strokeWidth={1.5} />
      <Rect x={hoop.x - 40} y={hoop.y - 106} width={36} height={26} rx={3} fill="#fff" stroke={INK} strokeWidth={1.5} />
      <Rect x={hoop.x - 29} y={hoop.y - 98} width={14} height={10} fill="none" stroke="#e4572e" strokeWidth={2} />
      <Rect x={hoop.x - 6} y={hoop.y - 98} width={6} height={4} fill="#5b6470" />
      <Ellipse cx={hoop.x - 22} cy={hoop.y - 78} rx={9} ry={3} fill="none" stroke="#e4572e" strokeWidth={2.5} />
      <Path d={`M${hoop.x - 31} ${hoop.y - 77} L${hoop.x - 28} ${hoop.y - 66} L${hoop.x - 16} ${hoop.y - 66} L${hoop.x - 13} ${hoop.y - 77}`} fill="none" stroke="#fff" strokeWidth={1.2} />
      {facts.turns > 0 && <Ellipse cx={ball.x} cy={ball.y - 7} rx={16} ry={14} fill="url(#yard2dGlow)" />}
      <Circle cx={ball.x} cy={ball.y - 7} r={7} fill="#e8812d" stroke={INK} strokeWidth={1.5} />
      <Path d={`M${ball.x - 7} ${ball.y - 7} H${ball.x + 7} M${ball.x} ${ball.y - 14} V${ball.y}`} stroke={INK} strokeWidth={1} />
      {/* Training: running shoes on the driveway. */}
      {facts.train ? (
        <G stroke={INK} strokeWidth={1.2}>
          <Path d={`M${tr.x - 22} ${tr.y - 8} q0 -9 9 -9 l5 3 q6 2 9 6 v4 h-23 z`} fill="#ff6b3d" />
          <Rect x={tr.x - 22} y={tr.y - 5} width={23} height={3} fill="#fff" />
          <Path d={`M${tr.x - 2} ${tr.y - 3} q0 -9 9 -9 l5 3 q6 2 9 6 v4 h-23 z`} fill="#ff6b3d" />
          <Rect x={tr.x - 2} y={tr.y} width={23} height={3} fill="#fff" />
        </G>
      ) : null}
      {/* The featured Global (0448): its prop, glowing while it's new to you. */}
      {facts.global ? (
        <G>
          {facts.global.glow && <Ellipse cx={gl.x} cy={gl.y - 2} rx={26} ry={9} fill="url(#yard2dGlowG)" />}
          <GlobalProp2D prop={facts.global.prop} name={facts.global.name} x={gl.x} y={gl.y} />
        </G>
      ) : null}
      {/* The Move board on its posts, your place on it, the league's pennant. */}
      <Rect x={board.x - 24} y={bTop + BOARD_H - 2} width={4} height={board.y - bTop - BOARD_H + 2} fill="#4a3a2c" stroke={INK} strokeWidth={1.2} />
      <Rect x={board.x + 20} y={bTop + BOARD_H - 2} width={4} height={board.y - bTop - BOARD_H + 2} fill="#4a3a2c" stroke={INK} strokeWidth={1.2} />
      <Rect x={board.x - BOARD_W / 2} y={bTop} width={BOARD_W} height={BOARD_H} rx={5} fill="#1b1c22" stroke={INK} strokeWidth={2} />
      <SvgText x={board.x} y={bTop + 12} fill="#ffd25a" fontFamily="monospace" fontSize={7} textAnchor="middle">
        MOVE BOARD
      </SvgText>
      <SvgText x={board.x} y={bTop + 30} fill="#ffd25a" fontFamily="monospace" fontWeight="bold" fontSize={score.length > 5 ? (17 * 5) / score.length : 17} textAnchor="middle">
        {score}
      </SvgText>
      {scoreLine ? (
        <SvgText x={board.x} y={bTop + 45} fill="#ffb648" fontFamily="monospace" fontSize={scoreLine.length > 16 ? (7 * 16) / scoreLine.length : 7} textAnchor="middle">
          {scoreLine}
        </SvgText>
      ) : null}
      <Path d={`M${board.x + BOARD_W / 2} ${bTop + 3} L${board.x + BOARD_W / 2 + 13} ${bTop + 8} L${board.x + BOARD_W / 2} ${bTop + 13} Z`} fill={facts.pennant ?? '#d9a441'} stroke={INK} strokeWidth={1} />
      {/* A rivalry: the flag in your side's colour. */}
      {facts.team ? (
        <G>
          <Rect x={tm.x - 1.5} y={tm.y - 96} width={3} height={96} fill="#d7d7d7" stroke={INK} strokeWidth={1} />
          <Path d={`M${tm.x + 1.5} ${tm.y - 93} Q${tm.x + 15} ${tm.y - 98} ${tm.x + 28} ${tm.y - 90} Q${tm.x + 15} ${tm.y - 82} ${tm.x + 1.5} ${tm.y - 83} Z`} fill={facts.team} stroke={INK} strokeWidth={1.2} />
        </G>
      ) : null}
      {/* Breathless minutes: a heart on a stake that fills from the bottom. */}
      {heart != null ? (
        <G opacity={0.9}>
          <Rect x={hp.x - 1.25} y={hp.y - 16} width={2.5} height={16} fill="#7a5a3a" />
          <Path d={heartPath(hp.x, hp.y - 14)} fill="#fff" />
          <Rect x={hp.x - 16} y={hp.y - 14 - heart * 28} width={32} height={heart * 28} fill="#e0245e" clipPath="url(#yard2dHeart)" />
          <Path d={heartPath(hp.x, hp.y - 14)} fill="none" stroke={INK} strokeWidth={1.3} />
        </G>
      ) : null}
      {/* Pup Up's toy box (0449): a crate with a ball, a frisbee and a bone. */}
      {facts.toys ? (
        <G>
          {facts.toys.glow && <Ellipse cx={ty.x} cy={ty.y - 2} rx={22} ry={6} fill="url(#yard2dGlow)" />}
          <Circle cx={ty.x - 7} cy={ty.y - 15} r={5} fill="#d1423a" stroke={INK} strokeWidth={1} />
          <Ellipse cx={ty.x + 7} cy={ty.y - 16} rx={7} ry={3} fill="#6b5fd6" stroke={INK} strokeWidth={1} transform={`rotate(-20 ${ty.x + 7} ${ty.y - 16})`} />
          <Rect x={ty.x - 14} y={ty.y - 12} width={28} height={14} rx={1.5} fill="#a8743f" stroke={INK} strokeWidth={1.2} />
          <Path d={`M${ty.x - 14} ${ty.y - 5} H${ty.x + 14}`} stroke="#7a5230" strokeWidth={1} />
        </G>
      ) : null}
      {/* The Daily Sniff (0455): today's paper, rolled with a red band. */}
      {facts.paper ? (
        <G>
          <Ellipse cx={pp.x} cy={pp.y - 2} rx={26} ry={7} fill="url(#yard2dGlow)" />
          <G transform={`rotate(-12 ${pp.x} ${pp.y - 6})`}>
            <Rect x={pp.x - 18} y={pp.y - 12} width={36} height={11} rx={5.5} fill="#f2ecdc" stroke={INK} strokeWidth={1.2} />
            <Rect x={pp.x - 17} y={pp.y - 11} width={8} height={9} rx={4} fill="#161826" />
            <Path d={`M${pp.x - 6} ${pp.y - 9} H${pp.x + 6} M${pp.x - 6} ${pp.y - 6} H${pp.x + 4} M${pp.x - 6} ${pp.y - 3.5} H${pp.x + 6}`} stroke="#8a857a" strokeWidth={1} />
            <Rect x={pp.x + 9} y={pp.y - 12.5} width={3} height={12} fill="#d1423a" />
          </G>
        </G>
      ) : null}
      {/* Hound Legends (0511): a mossy signpost, LEGENDS pointing left, out of the yard. */}
      {facts.legends ? (
        <G>
          {facts.legends.glow && <Ellipse cx={lg.x} cy={lg.y - 2} rx={22} ry={6} fill="url(#yard2dGlow)" />}
          <Rect x={lg.x - 1.8} y={lg.y - 44} width={3.6} height={44} fill="#5e3b20" stroke={INK} strokeWidth={1} />
          <Path d={`M${lg.x - 22} ${lg.y - 36} l6 -6 h32 v12 h-32 z`} fill="#8a5a33" stroke={INK} strokeWidth={1.1} />
          <SvgText x={lg.x - 1} y={lg.y - 33} fill="#f4e6cc" fontSize={6.5} fontWeight="bold" textAnchor="middle">
            LEGENDS
          </SvgText>
          <Path d={`M${lg.x + 16} ${lg.y - 22} l-5 -5 h-22 v10 h22 z`} fill="#8a5a33" stroke={INK} strokeWidth={1.1} />
          <Ellipse cx={lg.x - 1} cy={lg.y - 22} rx={3.2} ry={2} fill="#79a85a" />
          <Ellipse cx={lg.x} cy={lg.y - 45} rx={4.5} ry={2.6} fill="#5f8a45" />
          <Ellipse cx={lg.x - 1} cy={lg.y - 1.5} rx={6} ry={2.6} fill="#5f8a45" />
        </G>
      ) : null}
      {/* The year's gift (0453): lavender paper, a gold ribbon and bow. */}
      {facts.gift ? (
        <G>
          {facts.gift.glow && <Ellipse cx={gf.x} cy={gf.y - 2} rx={22} ry={6} fill="url(#yard2dGlow)" />}
          <Rect x={gf.x - 12} y={gf.y - 18} width={24} height={18} rx={1.5} fill="#9a8ae0" stroke={INK} strokeWidth={1.2} />
          <Rect x={gf.x - 13.5} y={gf.y - 22} width={27} height={5} rx={1} fill="#8371d1" stroke={INK} strokeWidth={1.2} />
          <Rect x={gf.x - 2} y={gf.y - 22} width={4} height={22} fill="#e8b84a" />
          <Ellipse cx={gf.x - 5} cy={gf.y - 25} rx={5} ry={3} fill="none" stroke="#e8b84a" strokeWidth={2} />
          <Ellipse cx={gf.x + 5} cy={gf.y - 25} rx={5} ry={3} fill="none" stroke="#e8b84a" strokeWidth={2} />
        </G>
      ) : null}
      {/* The stick (Fetch Trail) and the bone pile (Bone Pile), with a glow
          while their day's Bones wait. */}
      {facts.stick ? (
        <G>
          {facts.stick.glow && <Ellipse cx={st.x} cy={st.y - 2} rx={28} ry={7} fill="url(#yard2dGlow)" />}
          <Path d={`M${st.x - 20} ${st.y} L${st.x + 20} ${st.y - 7}`} stroke="#7a5230" strokeWidth={5} strokeLinecap="round" />
          <Path d={`M${st.x + 6} ${st.y - 4} L${st.x + 12} ${st.y - 12}`} stroke="#7a5230" strokeWidth={2.5} strokeLinecap="round" />
        </G>
      ) : null}
      {facts.pile ? (
        <G>
          {facts.pile.glow && <Ellipse cx={pl.x} cy={pl.y - 3} rx={24} ry={7} fill="url(#yard2dGlow)" />}
          {[
            [-9, -2, -8],
            [9, -3, 12],
            [0, -9, -20],
          ].map(([dx, dy, r], i) => (
            <G key={i} transform={`translate(${pl.x + dx} ${pl.y + dy}) rotate(${r})`} fill="#f3e6c8" stroke={INK} strokeWidth={1}>
              <Rect x={-8} y={-2} width={16} height={4} />
              <Circle cx={-8} cy={-2.5} r={2.6} />
              <Circle cx={-8} cy={2.5} r={2.6} />
              <Circle cx={8} cy={-2.5} r={2.6} />
              <Circle cx={8} cy={2.5} r={2.6} />
            </G>
          ))}
        </G>
      ) : null}
    </G>
  );
}

// The featured Global's prop drawn flat (globalProps.ts in 3D): a garden
// globe, a putting green with its flag, a ball cart, or a yard sign with the
// game's short name. Feet at (x, y), about 36 tall.
function GlobalProp2D({ prop, name, x, y }: { prop: YardProp; name: string; x: number; y: number }) {
  if (prop === 'globe')
    return (
      <G stroke={INK} strokeWidth={1.2}>
        <Path d={`M${x - 8} ${y} L${x - 5} ${y - 14} L${x + 5} ${y - 14} L${x + 8} ${y} Z`} fill="#d8d0c2" />
        <Circle cx={x} cy={y - 25} r={12} fill="#2f7fd6" />
        <Path d={`M${x - 9} ${y - 30} q5 -4 9 0 q3 4 -2 7 q-5 1 -7 -7 Z M${x + 3} ${y - 20} q5 -2 6 3 q-4 3 -6 -3 Z`} fill="#58b25a" strokeWidth={0.8} />
        <Circle cx={x - 4} cy={y - 29} r={2.5} fill="#fff" opacity={0.6} stroke="none" />
      </G>
    );
  if (prop === 'green')
    return (
      <G stroke={INK} strokeWidth={1.2}>
        <Ellipse cx={x} cy={y - 4} rx={22} ry={7} fill="#7fd07a" />
        <Ellipse cx={x + 6} cy={y - 4} rx={3} ry={1.4} fill="#1b1c22" />
        <Rect x={x + 5.5} y={y - 36} width={1.5} height={32} fill="#eee" />
        <Path d={`M${x + 7} ${y - 36} L${x + 20} ${y - 31} L${x + 7} ${y - 26} Z`} fill="#e4572e" />
        <Circle cx={x - 8} cy={y - 5} r={2} fill="#fff" />
      </G>
    );
  if (prop === 'cart')
    return (
      <G stroke={INK} strokeWidth={1.2}>
        <Rect x={x - 16} y={y - 24} width={32} height={16} rx={2} fill="#3a6fc4" />
        {[-10, -4, 2, 8].map((d) => (
          <Circle key={d} cx={x + d + 1} cy={y - 26} r={3} fill="#fff" strokeWidth={0.8} />
        ))}
        <Path d={`M${x + 16} ${y - 22} L${x + 24} ${y - 34}`} fill="none" strokeWidth={2} />
        <Circle cx={x - 10} cy={y - 4} r={4} fill="#333" />
        <Circle cx={x + 10} cy={y - 4} r={4} fill="#333" />
      </G>
    );
  // The Global's own name, on two lines when it's long (signLines).
  const lines = signLines(name);
  return (
    <G stroke={INK} strokeWidth={1.2}>
      <Rect x={x - 12} y={y - 14} width={2.5} height={14} fill="#7a5a3a" />
      <Rect x={x + 9.5} y={y - 14} width={2.5} height={14} fill="#7a5a3a" />
      <Rect x={x - 24} y={y - 36} width={48} height={22} rx={3} fill="#fff" />
      {lines.map((line, k) => (
        <SvgText
          key={k}
          x={x}
          y={lines.length === 1 ? y - 21 : y - 26 + k * 8}
          fill="#5a3fc0"
          stroke="none"
          fontSize={Math.min(lines.length === 1 ? 9.5 : 7.5, 64 / Math.max(6, line.length))}
          fontWeight="bold"
          textAnchor="middle"
        >
          {line.toUpperCase()}
        </SvgText>
      ))}
    </G>
  );
}
