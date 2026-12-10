import React, { useMemo } from 'react';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { groundPath, type Perspective } from '../components/perspective';
import { FAR_YD, HALF_W_YD, P, Pair, TARGET_COLORS, rangeView, toGround } from './rangeGeom';
import type { RangeTarget } from './rangeApi';

// Hound Range in 2D (every build; 1.3.0 draws it in 3D, rangeWorld.ts): the
// range seen from behind your hound in its bay, the seven targets on the
// grass, nets down both sides, the back wall (HOUND RANGE and the sponsor's
// boards) and the trees behind. Every point goes through project()
// (rangeGeom's P and Pair), so the targets, the aim line and the ball's
// flight line up.


export interface RangeArtProps {
  w: number;
  h: number;
  targets: RangeTarget[];
  // Where you're aiming (yards), with the club's yards for the label.
  aim: { d: number; x: number } | null;
  // The ball now: on the tee, or in flight (yards; h in the air).
  ball: { d: number; x: number; h: number; golden?: boolean } | null;
  // Today's balls, where they stopped.
  marks: { d: number; x: number }[];
  lit: number | null;
  next: number | null;
  flashTarget: number | null;
  sponsor: { color: string; sign: string; target: number | null; wall: boolean } | null;
  goldenColor: string;
}

const ringPts = (t: RangeTarget, r: number, n = 28): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return toGround(t.yd + Math.sin(a) * r, t.x + Math.cos(a) * r);
  });

export function RangeArt({ w, h, targets, aim, ball, marks, lit, next, flashTarget, sponsor, goldenColor }: RangeArtProps) {
  const v = useMemo(() => rangeView(w, h), [w, h]);
  const stripes = useMemo(() => {
    const out: { d: string; fill: string }[] = [];
    for (let d = 0, i = 0; d < FAR_YD; d += 12.5, i++) {
      out.push({
        d: groundPath(v, [toGround(d, -HALF_W_YD * 1.6), toGround(d, HALF_W_YD * 1.6), toGround(d + 12.5, HALF_W_YD * 1.6), toGround(d + 12.5, -HALF_W_YD * 1.6)], true),
        fill: i % 2 ? '#5fae4f' : '#6bbb59',
      });
    }
    return out;
  }, [v]);
  const back = P(v, FAR_YD, 0);
  const horizon = back.y;
  const wallH = Math.max(14, h * 0.05);

  return (
    <Svg width={w} height={h}>
      <Defs>
        <LinearGradient id="rsky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#8fd0ff" />
          <Stop offset="1" stopColor="#d8f0ff" />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={w} height={h} fill="url(#rsky)" />
      {/* Trees behind the wall. */}
      {Array.from({ length: 18 }, (_, i) => {
        const x = (i + 0.5) * (w / 18);
        const r = 10 + ((i * 37) % 9);
        return <Circle key={i} cx={x} cy={horizon - wallH - r * 0.4} r={r} fill={i % 3 ? '#3d8a48' : '#2f7a3d'} />;
      })}
      {stripes.map((s, i) => (
        <Path key={i} d={s.d} fill={s.fill} />
      ))}
      {/* A line across the grass every 25 yards (the screen labels them down
          both edges), the 50s stronger. */}
      {[25, 50, 75, 100, 125, 150, 175, 200].map((d) => {
        const a = P(v, d, -HALF_W_YD);
        const b = P(v, d, HALF_W_YD);
        return <Line key={d} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#ffffff" strokeOpacity={d % 50 === 0 ? 0.5 : 0.25} strokeWidth={Math.max(0.8, 2 * a.s)} />;
      })}
      {/* The back wall: HOUND RANGE and the sponsor's boards. */}
      <Rect x={0} y={horizon - wallH} width={w} height={wallH} fill="#2b3442" />
      {[0.18, 0.5, 0.82].map((k, i) => {
        const sp = sponsor?.wall && i !== 1;
        return (
          <G key={k}>
            <Rect x={w * k - w * 0.14} y={horizon - wallH + 2} width={w * 0.28} height={wallH - 4} rx={2} fill={sp ? sponsor!.color : '#11161f'} />
            <SvgText x={w * k} y={horizon - wallH / 2 + 3.5} fontSize={Math.min(11, wallH * 0.6)} fontWeight="700" fill={sp ? '#fff' : '#ffd23f'} textAnchor="middle">
              {sp ? sponsor!.sign.slice(0, 16) : 'HOUND RANGE'}
            </SvgText>
          </G>
        );
      })}
      {/* The nets down both sides. */}
      {[-1, 1].map((side) => {
        const posts = [0, 40, 80, 120, 160, 200, FAR_YD];
        return (
          <G key={side}>
            {posts.map((d) => {
              const a = P(v, d, side * HALF_W_YD);
              const top = Pair(v, d, side * HALF_W_YD, 14);
              return <Line key={d} x1={a.x} y1={a.y} x2={top.x} y2={top.y} stroke="#e8e8e8" strokeWidth={Math.max(1, 3 * a.s)} />;
            })}
            <Line x1={Pair(v, 0, side * HALF_W_YD, 14).x} y1={Pair(v, 0, side * HALF_W_YD, 14).y} x2={Pair(v, FAR_YD, side * HALF_W_YD, 14).x} y2={Pair(v, FAR_YD, side * HALF_W_YD, 14).y} stroke="#ffffff" strokeOpacity={0.5} strokeWidth={1} />
          </G>
        );
      })}

      {/* Today's balls, where they stopped. */}
      {marks.map((m, i) => {
        const p = P(v, m.d, m.x);
        return <Circle key={i} cx={p.x} cy={p.y} r={Math.max(1.2, 3 * p.s)} fill="#ffffff" opacity={0.55} />;
      })}

      {/* The targets, far first. */}
      {[...targets].sort((a, b) => b.yd - a.yd).map((t) => {
        const col = sponsor?.target === t.yd ? sponsor.color : TARGET_COLORS[t.yd] ?? '#ef5a5a';
        const flag = Pair(v, t.yd + t.r * 0.2, t.x, 5);
        const base = P(v, t.yd + t.r * 0.2, t.x);
        const isLit = lit === t.yd;
        const isNext = next === t.yd;
        const flash = flashTarget === t.yd;
        const label = sponsor?.target === t.yd ? `${sponsor.sign.slice(0, 10)} ${t.yd}` : String(t.yd);
        const fs = Math.max(8, 13 * base.s + 3);
        return (
          <G key={t.yd}>
            {(isLit || isNext || flash) && <Path d={groundPath(v, ringPts(t, t.r * 1.25), true)} fill={flash ? '#ffffff' : '#fff27a'} opacity={flash ? 0.7 : 0.55} />}
            <Path d={groundPath(v, ringPts(t, t.r), true)} fill={col} />
            <Path d={groundPath(v, ringPts(t, (t.r * 2) / 3), true)} fill="#ffffff" />
            <Path d={groundPath(v, ringPts(t, (t.r * 2) / 3 - 0.6), true)} fill={col} opacity={0.85} />
            <Path d={groundPath(v, ringPts(t, t.r / 3), true)} fill="#ffffff" />
            <Circle cx={base.x} cy={base.y} r={Math.max(1, 2 * base.s)} fill="#222" />
            <Line x1={base.x} y1={base.y} x2={flag.x} y2={flag.y} stroke="#f4f4f4" strokeWidth={1.2} />
            <Rect x={flag.x - (label.length * fs * 0.32 + 4)} y={flag.y - fs - 2} width={label.length * fs * 0.64 + 8} height={fs + 4} rx={3} fill={col} />
            <SvgText x={flag.x} y={flag.y - 4} fontSize={fs} fontWeight="700" fill="#fff" textAnchor="middle">
              {label}
            </SvgText>
          </G>
        );
      })}

      {/* The aim: a dashed line from the tee to the spot. */}
      {aim && (() => {
        const pts = Array.from({ length: 16 }, (_, i) => P(v, (aim.d * (i + 0.5)) / 16, (aim.x * (i + 0.5)) / 16));
        const end = P(v, aim.d, aim.x);
        const rr = Math.max(4, 22 * end.s);
        return (
          <G>
            {pts.map((p, i) => (
              <Circle key={i} cx={p.x} cy={p.y} r={Math.max(1.5, 4 * p.s)} fill="#fff7a8" />
            ))}
            <Ellipse cx={end.x} cy={end.y} rx={rr} ry={rr * 0.45} fill="none" stroke="#fff7a8" strokeWidth={2.5} />
            <Rect x={end.x - 26} y={end.y - rr * 0.45 - 22} width={52} height={18} rx={9} fill="#1c2430" opacity={0.85} />
            <SvgText x={end.x} y={end.y - rr * 0.45 - 9} fontSize={12} fontWeight="700" fill="#fff" textAnchor="middle">
              {`${Math.round(aim.d)} yd`}
            </SvgText>
          </G>
        );
      })()}

      {/* The bay: the mat, its walls, your hound beside the tee. */}
      <Bay v={v} w={w} h={h} />

      {/* The ball. */}
      {ball && (() => {
        const g = P(v, ball.d, ball.x);
        const a = Pair(v, ball.d, ball.x, ball.h);
        const r = Math.max(4.5, 12 * a.s);
        return (
          <G>
            <Ellipse cx={g.x} cy={g.y} rx={r} ry={r * 0.4} fill="#000" opacity={0.22} />
            <Circle cx={a.x} cy={a.y - r} r={r} fill={ball.golden ? goldenColor : '#ffffff'} stroke="#c9c9c9" strokeWidth={0.8} />
          </G>
        );
      })()}
    </Svg>
  );
}

function Bay({ v, w, h }: { v: Perspective; w: number; h: number }) {
  const tee = P(v, 0, 0);
  const mat = groundPath(v, [toGround(-2, -4), toGround(-2, 4), toGround(4, 3.5), toGround(4, -3.5)], true);
  const k = Math.max(0.8, tee.s * 1.6);
  const hx = tee.x - 46 * k;
  const hy = h - 6;
  return (
    <G>
      <Path d={mat} fill="#2f6b3a" stroke="#244f2c" strokeWidth={2} />
      {/* The bay's partitions either side. */}
      <Path d={`M0 ${h} L0 ${h * 0.72} L${w * 0.07} ${h * 0.76} L${w * 0.07} ${h} Z`} fill="#c9d3df" />
      <Path d={`M${w} ${h} L${w} ${h * 0.72} L${w * 0.93} ${h * 0.76} L${w * 0.93} ${h} Z`} fill="#c9d3df" />
      <Rect x={tee.x - 2} y={tee.y - 2} width={4} height={6} fill="#f2e6c9" />
      {/* Your hound from behind, club in paw. */}
      <Ellipse cx={hx} cy={hy} rx={24 * k} ry={6 * k} fill="#000" opacity={0.2} />
      <Ellipse cx={hx} cy={hy - 22 * k} rx={17 * k} ry={22 * k} fill="#a5672f" />
      <Circle cx={hx} cy={hy - 50 * k} r={13 * k} fill="#b8763a" />
      <Ellipse cx={hx - 12 * k} cy={hy - 46 * k} rx={5 * k} ry={10 * k} fill="#7a4a1f" />
      <Ellipse cx={hx + 12 * k} cy={hy - 46 * k} rx={5 * k} ry={10 * k} fill="#7a4a1f" />
      <Path d={`M${hx - 4 * k} ${hy - 6 * k} q -16 ${4 * k} -18 ${-14 * k}`} stroke="#a5672f" strokeWidth={5 * k} fill="none" strokeLinecap="round" />
      <Line x1={hx + 12 * k} y1={hy - 26 * k} x2={tee.x - 4} y2={tee.y + 2} stroke="#d9d9d9" strokeWidth={2.5 * k} strokeLinecap="round" />
      <Rect x={tee.x - 9} y={tee.y - 1} width={10} height={4} rx={1.5} fill="#5b6470" />
    </G>
  );
}
