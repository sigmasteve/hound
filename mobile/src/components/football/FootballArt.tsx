import React from 'react';
import { Circle, Ellipse, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { crowdDots, project, sizeAt, type Perspective } from '../perspective';
import { font } from '../../theme/tokens';

// Punt, Pass & Kick's field (0298), in 2.5D like every Hound sport: seen
// from behind the near end, the far end narrower, a stand of fans past the
// far end zone, hounds with shadows that shrink with distance and a real
// football. Field yards run 0 to 120 (0-10 your end zone, 10-110 the
// field, 110-120 theirs); a view shows yards `from` (near) to `to` (far),
// and every point goes through project().

export const TURF = '#2f8a3c';
export const TURF_ALT = '#35994a';
export const ENDZONE = '#6a4fd0';
export const ME = '#6a4fd0';
export const THEM = '#c8283c';

// The goalposts: the uprights' shares across, and the crossbar's and the
// uprights' heights in the players' units (sizeAt's scale; a hound is ~45).
export const UPRIGHT_LX = 0.4;
export const UPRIGHT_RX = 0.6;
export const GOAL_BAR = 60;
export const GOAL_TOP = 160;

export interface FieldView {
  v: Perspective;
  from: number;
  to: number;
}

// A field yard and a share across (0 left sideline, 1 right) to the screen.
export function at(f: FieldView, yard: number, x: number) {
  return project(f.v, x, (f.to - yard) / (f.to - f.from));
}

function quad(f: FieldView, x0: number, y0: number, x1: number, y1: number): string {
  return [at(f, y0, x0), at(f, y0, x1), at(f, y1, x1), at(f, y1, x0)].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export const FieldArt = React.memo(function FieldArt({ f, sponsor }: { f: FieldView; sponsor?: string | null }) {
  const { v } = f;
  const stripes: React.ReactNode[] = [];
  for (let y = Math.floor(f.from / 5) * 5; y < Math.min(f.to, 110); y += 5) {
    const y0 = Math.max(y, f.from);
    stripes.push(<Polygon key={`s${y}`} points={quad(f, -0.25, y0, 1.25, Math.min(y + 5, f.to))} fill={(y / 5) % 2 ? TURF : TURF_ALT} />);
  }
  const lines: React.ReactNode[] = [];
  for (let y = Math.ceil(f.from / 5) * 5; y <= Math.min(110, f.to); y += 5) {
    const a = at(f, y, 0);
    const b = at(f, y, 1);
    lines.push(<Line key={`l${y}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#fff" strokeWidth={(y % 10 ? 1 : 1.8) * a.s} opacity={0.9} />);
    if (y % 10 === 0 && y > 10 && y < 110) {
      const n = y <= 60 ? y - 10 : 110 - y;
      for (const x of [0.12, 0.88]) {
        const p = at(f, y, x);
        lines.push(
          <SvgText key={`n${y}${x}`} x={p.x} y={p.y - 3 * p.s} fontSize={sizeAt(v, p.s, 15)} fontFamily={font.headingSemibold} fontWeight="700" fill="#fff" opacity={0.85} textAnchor="middle">
            {n}
          </SvgText>,
        );
      }
    }
  }
  const sideL = [at(f, f.from, 0), at(f, Math.min(f.to, 120), 0)];
  const sideR = [at(f, f.from, 1), at(f, Math.min(f.to, 120), 1)];
  const ez = f.to > 110;
  const ezMid = at(f, 115, 0.5);
  // The goalposts, at the players' scale (sizeAt, like the hounds) so a
  // hound stands about 0.6 of the crossbar's height: the post up to the
  // crossbar at 60, the uprights to 160 (GOAL_BAR, GOAL_TOP).
  const post = at(f, 120, 0.5);
  const pl = at(f, 120, UPRIGHT_LX);
  const pr = at(f, 120, UPRIGHT_RX);
  const ps = sizeAt(v, post.s, 100) / 100;
  const bar = GOAL_BAR * ps;
  const top = GOAL_TOP * ps;
  return (
    <G>
      <Rect x={0} y={0} width={v.w} height={v.stand + 6} fill="#1d2a3a" />
      {crowdDots(v.w, v.stand, v.w < 340).map((d, i) => (
        <Circle key={i} cx={d.x} cy={d.y} r={1.6} fill={d.c} opacity={0.9} />
      ))}
      <Rect x={0} y={v.stand - 4} width={v.w} height={8} fill="#0e151f" />
      {sponsor ? (
        <SvgText x={v.w / 2} y={v.stand + 1} fontSize={7} fill="#fff" textAnchor="middle" opacity={0.8}>
          {sponsor.toUpperCase()}
        </SvgText>
      ) : null}
      {stripes}
      {ez && <Polygon points={quad(f, 0, 110, 1, Math.min(120, f.to))} fill={ENDZONE} />}
      {ez && (
        <SvgText x={ezMid.x} y={ezMid.y + 4 * ezMid.s} fontSize={sizeAt(v, ezMid.s, 16)} fontFamily={font.headingSemibold} fontWeight="800" fill="#fff" textAnchor="middle" opacity={0.9}>
          HOUND
        </SvgText>
      )}
      {lines}
      <Line x1={sideL[0].x} y1={sideL[0].y} x2={sideL[1].x} y2={sideL[1].y} stroke="#fff" strokeWidth={2} />
      <Line x1={sideR[0].x} y1={sideR[0].y} x2={sideR[1].x} y2={sideR[1].y} stroke="#fff" strokeWidth={2} />
      {f.to >= 118 && (
        <Path
          d={`M${post.x},${post.y} v${-bar} M${pl.x},${post.y - bar} H${pr.x} M${pl.x},${post.y - bar} V${post.y - top} M${pr.x},${post.y - bar} V${post.y - top}`}
          stroke="#ffd24a"
          strokeWidth={Math.max(1.5, 3.2 * ps)}
          fill="none"
          strokeLinecap="round"
        />
      )}
    </G>
  );
});

// A hound standing on the field: shadow, legs, jersey (with a number),
// head, ears and helmet. `k` scales it up close.
export function Hound({ f, yard, x, color = ME, num, ball = false, k = 1, helmet }: { f: FieldView; yard: number; x: number; color?: string; num?: string; ball?: boolean; k?: number; helmet?: string }) {
  const p = at(f, yard, x);
  // sizeAt rounds, so scale from 100 for a smooth size.
  const s = (sizeAt(f.v, p.s, 100) / 100) * 1.45 * k;
  const X = p.x;
  const Y = p.y;
  return (
    <G>
      <Ellipse cx={X + 4 * s} cy={Y} rx={14 * s} ry={4 * s} fill="#000" opacity={0.25} />
      <Rect x={X - 6 * s} y={Y - 12 * s} width={4 * s} height={12 * s} rx={2 * s} fill="#8a5a2b" />
      <Rect x={X + 2 * s} y={Y - 12 * s} width={4 * s} height={12 * s} rx={2 * s} fill="#8a5a2b" />
      <Rect x={X - 10 * s} y={Y - 30 * s} width={20 * s} height={20 * s} rx={6 * s} fill={color} />
      {num ? (
        <SvgText x={X} y={Y - 16 * s} fontSize={9 * s} fontFamily={font.headingSemibold} fontWeight="800" fill="#fff" textAnchor="middle">
          {num}
        </SvgText>
      ) : null}
      <Ellipse cx={X - 9 * s} cy={Y - 38 * s} rx={4 * s} ry={7 * s} fill="#6b4220" />
      <Ellipse cx={X + 9 * s} cy={Y - 38 * s} rx={4 * s} ry={7 * s} fill="#6b4220" />
      <Circle cx={X} cy={Y - 37 * s} r={9 * s} fill="#a8723f" />
      <Path d={`M${X - 9 * s},${Y - 40 * s} a${9 * s} ${9 * s} 0 0 1 ${18 * s} 0 z`} fill={helmet ?? color} />
      <Circle cx={X} cy={Y - 33 * s} r={2.4 * s} fill="#2a1a0e" />
      {ball ? <Football x={X + 11 * s} y={Y - 22 * s} size={s * 0.9} /> : null}
    </G>
  );
}

// An official under the posts: striped shirt and cap; arms down, both up
// (good) or crossing and waving (no good; `wave` 0..1 swings them).
export function Official({ f, yard, x, signal, wave = 0 }: { f: FieldView; yard: number; x: number; signal: 'none' | 'good' | 'no'; wave?: number }) {
  const p = at(f, yard, x);
  const s = (sizeAt(f.v, p.s, 100) / 100) * 1.05;
  const X = p.x;
  const Y = p.y;
  const sh = Y - 28 * s; // shoulders
  const arm = 16 * s;
  const sw = Math.sin(wave * Math.PI * 4) * 0.6;
  const arms =
    signal === 'good'
      ? [
          [X - 7 * s, sh, X - 9 * s, sh - arm],
          [X + 7 * s, sh, X + 9 * s, sh - arm],
        ]
      : signal === 'no'
        ? [
            [X - 7 * s, sh, X + arm * Math.cos(0.3 + sw) - 7 * s, sh + arm * Math.sin(0.3 + sw) * 0.4],
            [X + 7 * s, sh, X - arm * Math.cos(0.3 + sw) + 7 * s, sh + arm * Math.sin(0.3 + sw) * 0.4],
          ]
        : [
            [X - 7 * s, sh, X - 9 * s, sh + 13 * s],
            [X + 7 * s, sh, X + 9 * s, sh + 13 * s],
          ];
  return (
    <G>
      <Ellipse cx={X + 3 * s} cy={Y} rx={10 * s} ry={3 * s} fill="#000" opacity={0.25} />
      <Rect x={X - 5 * s} y={Y - 12 * s} width={4 * s} height={12 * s} rx={2 * s} fill="#222" />
      <Rect x={X + 1 * s} y={Y - 12 * s} width={4 * s} height={12 * s} rx={2 * s} fill="#222" />
      <Rect x={X - 8 * s} y={Y - 30 * s} width={16 * s} height={19 * s} rx={4 * s} fill="#f4f4f4" />
      {[-5, -1, 3].map((dx) => (
        <Rect key={dx} x={X + dx * s} y={Y - 30 * s} width={2 * s} height={19 * s} fill="#1a1a1a" />
      ))}
      {arms.map(([x1, y1, x2, y2], i) => (
        <Line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#f4f4f4" strokeWidth={4 * s} strokeLinecap="round" />
      ))}
      <Circle cx={X} cy={Y - 36 * s} r={7 * s} fill="#a8723f" />
      <Path d={`M${X - 7 * s},${Y - 38 * s} a${7 * s} ${7 * s} 0 0 1 ${14 * s} 0 z`} fill="#1a1a1a" />
    </G>
  );
}

// The real ball: brown, laced, tipped as it flies.
export function Football({ x, y, size = 1, rot = -25 }: { x: number; y: number; size?: number; rot?: number }) {
  const k = size;
  return (
    <G transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot})`}>
      <Ellipse cx={0} cy={0} rx={8 * k} ry={4.6 * k} fill="#7b3f1d" stroke="#4a230f" strokeWidth={0.8 * k} />
      <Line x1={-3 * k} y1={0} x2={3 * k} y2={0} stroke="#fff" strokeWidth={0.9 * k} />
      {[-2, 0, 2].map((d) => (
        <Line key={d} x1={d * k} y1={-1.2 * k} x2={d * k} y2={1.2 * k} stroke="#fff" strokeWidth={0.6 * k} />
      ))}
    </G>
  );
}

// A ball's flight from a ground point to another, as screen points along
// an arc (apex in screen pixels at the start's scale), for the replay.
export function flight(f: FieldView, from: [number, number], to: [number, number], apex: number, n = 24): { x: number; y: number; s: number }[] {
  const out: { x: number; y: number; s: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const yard = from[0] + (to[0] - from[0]) * t;
    const x = from[1] + (to[1] - from[1]) * t;
    const p = at(f, yard, x);
    out.push({ x: p.x, y: p.y - Math.sin(Math.PI * t) * apex * (1 - 0.5 * t), s: p.s });
  }
  return out;
}
