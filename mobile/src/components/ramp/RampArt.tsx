import React from 'react';
import Svg, { Circle, Ellipse, G, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { crowdDots, perspective, project, type Perspective } from '../perspective';

// Ramp Roll's arcade lane (0314), seen from behind the ball: the lane runs
// up to the hop, through perspective.ts's project() (x across the lane in
// shares, y from the hop (0) to you (1)); behind it stands the target, the
// rings and the corner pockets, in the server's own target numbers (u
// across, -1..1; v up it, 0..1), so where the server says a ball landed
// is where it's drawn. Arcade cabinets and a crowd either side.

export const RING_VALUES = [50, 40, 30, 20, 10];
// The rings, innermost first, as 0314's ramp_land has them.
export const RINGS: { v: number; ru: number; rv: number; color: string }[] = [
  { v: 0.6, ru: 0.165, rv: 0.059, color: '#e25d8f' },
  { v: 0.541, ru: 0.32, rv: 0.1, color: '#5cb8ff' },
  { v: 0.471, ru: 0.485, rv: 0.159, color: '#55c49a' },
  { v: 0.4, ru: 0.66, rv: 0.212, color: '#ff8a3d' },
  { v: 0.329, ru: 0.854, rv: 0.282, color: '#ffd24a' },
];
export const POCKETS = [
  { u: -0.806, v: 0.871 },
  { u: 0.806, v: 0.871 },
];

export function rampView(w: number, h: number): Perspective {
  return perspective(w, h, { stand: h * 0.5, a: 0.45, b: 0.6, near: 0, gap: 0, botW: w * 0.7 });
}
// The lane: x share across (0.5 the middle), y from the hop (0) to you (1).
export const R = (v: Perspective, x: number, y: number) => project(v, x, y);

// The target: its box on screen, above the hop.
export function targetBox(v: Perspective) {
  const hop = project(v, 0.5, 0);
  const halfW = (v.botW * v.a) / 2 * 1.25;
  const height = halfW * 1.65;
  return { cx: hop.x, bottom: hop.y - 6, halfW, height };
}
export function T(v: Perspective, u: number, vv: number) {
  const b = targetBox(v);
  return { x: b.cx + u * b.halfW, y: b.bottom - vv * b.height };
}

export function RampArt({
  w,
  h,
  ball,
  lit,
  score,
  ballNo,
  flash,
}: {
  w: number;
  h: number;
  // The ball: on the lane ({lane: [x, y]}) or on the target ({target: [u, v]}), with its size 0..1.
  ball?: { lane?: [number, number]; target?: [number, number]; size?: number; hot?: boolean } | null;
  // The ring (or 100) the last ball landed in, lit up.
  lit?: number | null;
  score: number;
  ballNo: number | null;
  flash?: string | null;
}) {
  const v = rampView(w, h);
  const b = targetBox(v);
  const dots = crowdDots(w, h * 0.12, true);
  const quad = (x0: number, x1: number, y0: number, y1: number) =>
    [R(v, x0, y0), R(v, x1, y0), R(v, x1, y1), R(v, x0, y1)].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const ring = (i: number) => {
    const r = RINGS[i];
    const c = T(v, 0, r.v);
    return { cx: c.x, cy: c.y, rx: r.ru * b.halfW, ry: r.rv * b.height };
  };
  const bulbs = Array.from({ length: 7 }, (_, i) => (i + 0.5) / 7);
  let ballEl: React.ReactNode = null;
  if (ball?.lane) {
    const p = R(v, ball.lane[0], ball.lane[1]);
    const r = Math.max(3, 15 * p.s * (ball.size ?? 1));
    ballEl = (
      <G>
        <Ellipse cx={p.x} cy={p.y} rx={r} ry={r * 0.28} fill="#000" opacity={0.3} />
        <Circle cx={p.x} cy={p.y - r} r={r} fill={ball.hot ? '#ff7a2f' : '#c98a4a'} />
        <Circle cx={p.x - r * 0.35} cy={p.y - r * 1.35} r={r * 0.28} fill="#fff" opacity={0.35} />
      </G>
    );
  } else if (ball?.target) {
    const p = T(v, ball.target[0], ball.target[1]);
    const r = Math.max(2.5, 7 * (ball.size ?? 1));
    ballEl = (
      <G>
        <Circle cx={p.x} cy={p.y} r={r} fill={ball.hot ? '#ff7a2f' : '#c98a4a'} />
        <Circle cx={p.x - r * 0.35} cy={p.y - r * 0.35} r={r * 0.28} fill="#fff" opacity={0.35} />
      </G>
    );
  }
  return (
    <Svg width={w} height={h}>
      <Rect x={0} y={0} width={w} height={h} fill="#1f1d33" />
      {dots.map((d, i) => (
        <Circle key={i} cx={d.x} cy={d.y} r={2.2} fill={d.c} opacity={0.8} />
      ))}
      {/* The next machines over. */}
      <Rect x={4} y={h * 0.13} width={w * 0.17} height={h * 0.5} rx={10} fill="#2b2846" />
      <Rect x={w - 4 - w * 0.17} y={h * 0.13} width={w * 0.17} height={h * 0.5} rx={10} fill="#2b2846" />
      {[0.2, 0.32, 0.44, 0.56].map((f) => (
        <G key={f}>
          <Circle cx={4 + w * 0.085} cy={h * f} r={3} fill="#ffd24a" opacity={0.7} />
          <Circle cx={w - 4 - w * 0.085} cy={h * f} r={3} fill="#ffd24a" opacity={0.7} />
        </G>
      ))}
      {/* The score above the target. */}
      <Rect x={w / 2 - 82} y={h * 0.13} width={164} height={26} rx={6} fill={flash ? '#ffd24a' : '#0b0a14'} stroke="#4b3cb3" strokeWidth={1.5} />
      <SvgText x={w / 2} y={h * 0.13 + 18} textAnchor="middle" fontSize={12.5} fontWeight="800" letterSpacing={1} fill={flash ? '#1d1c2b' : '#ffd24a'}>
        {flash ?? `SCORE ${score}${ballNo ? ` · BALL ${ballNo}/9` : ''}`}
      </SvgText>
      {/* The target. */}
      <Rect x={b.cx - b.halfW * 1.08} y={b.bottom - b.height * 1.02} width={b.halfW * 2.16} height={b.height * 1.04} rx={16} fill="#2c1f5c" />
      {[4, 3, 2, 1, 0].map((i) => {
        const e = ring(i);
        return (
          <Ellipse
            key={i}
            {...e}
            fill={i === 0 ? '#0b0a14' : '#141320'}
            stroke={RINGS[i].color}
            strokeWidth={lit === RING_VALUES[i] ? 5 : 3}
          />
        );
      })}
      {[4, 3, 2, 1].map((i) => {
        const e = ring(i);
        return (
          <SvgText key={`t${i}`} x={e.cx} y={e.cy + e.ry - 4} textAnchor="middle" fontSize={10} fontWeight="800" fill="#fff">
            {RING_VALUES[i]}
          </SvgText>
        );
      })}
      <SvgText x={ring(0).cx} y={ring(0).cy + 4} textAnchor="middle" fontSize={10} fontWeight="800" fill="#fff">
        50
      </SvgText>
      {POCKETS.map((pk) => {
        const c = T(v, pk.u, pk.v);
        return (
          <G key={pk.u}>
            {lit === 100 && <Circle cx={c.x} cy={c.y} r={0.107 * b.halfW * 2} fill="#ffd24a" opacity={0.3} />}
            <Ellipse cx={c.x} cy={c.y} rx={0.107 * b.halfW} ry={0.065 * b.height} fill="#0b0a14" stroke={lit === 100 ? '#ffd24a' : '#fff'} strokeWidth={2.5} />
            <SvgText x={c.x} y={c.y + 0.065 * b.height + 12} textAnchor="middle" fontSize={9} fontWeight="800" fill="#fff">
              100
            </SvgText>
          </G>
        );
      })}
      {/* The lane, its lit rails, the hop. */}
      <Polygon points={quad(-0.12, 0.08, 0, 1)} fill="#6a4fd3" />
      <Polygon points={quad(0.92, 1.12, 0, 1)} fill="#6a4fd3" />
      {bulbs.map((y) => {
        const l = R(v, -0.02, y);
        const r = R(v, 1.02, y);
        return (
          <G key={y}>
            <Circle cx={l.x} cy={l.y} r={1.8 + 1.4 * l.s} fill="#ffd24a" />
            <Circle cx={r.x} cy={r.y} r={1.8 + 1.4 * r.s} fill="#ffd24a" />
          </G>
        );
      })}
      <Polygon points={quad(0.08, 0.92, 0, 1)} fill="#b8834c" />
      <Polygon points={quad(0.46, 0.54, 0, 1)} fill="#c99a5c" />
      {[0.25, 0.37, 0.63, 0.75].map((x) => {
        const a = R(v, x, 0);
        const c = R(v, x, 1);
        return <Line key={x} x1={a.x} y1={a.y} x2={c.x} y2={c.y} stroke="#a3733f" strokeWidth={0.8} />;
      })}
      <Polygon points={quad(0.08, 0.92, 0, 0.05)} fill="#e3b77c" />
      {ballEl}
    </Svg>
  );
}
