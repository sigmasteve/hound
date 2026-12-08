import React from 'react';
import Svg, { Circle, Ellipse, G, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { TABLE } from './sim';
import type { PinballLook } from '../challenges/pinballApi';

// The table as a picture (0353), for the challenge's card and Today's
// pinned view: the same shapes the ball hits (sim.ts's TABLE), seen from
// the player's end, the far end narrower. Plain SVG, so every build shows
// it, 3D or not.

const COLORS: Record<PinballLook, { bg: string; field: string; wall: string; bumper: string; cap: string; sling: string; lit: string; unlit: string; ramp: string }> = {
  kennel: { bg: '#1b1d3a', field: '#2f6b4a', wall: '#c0874f', bumper: '#e8553c', cap: '#ffd166', sling: '#f0a04b', lit: '#ffb36b', unlit: '#24473a', ramp: '#9fd2ff' },
  park: { bg: '#9fd3ff', field: '#5fae4a', wall: '#8a5a32', bumper: '#e04b3a', cap: '#ffffff', sling: '#ffd166', lit: '#ffd166', unlit: '#3d7a30', ramp: '#ffd166' },
  beach: { bg: '#8fd3ff', field: '#e9d3a0', wall: '#fbf6ea', bumper: '#ff8a5b', cap: '#fff1c2', sling: '#4fb3e8', lit: '#ff8a5b', unlit: '#c9b07a', ramp: '#4fb3e8' },
  snow: { bg: '#d3e7f6', field: '#dcecf7', wall: '#9cc3e8', bumper: '#ffffff', cap: '#e5484d', sling: '#7b6ee0', lit: '#e5484d', unlit: '#b7cde0', ramp: '#7b6ee0' },
  moon: { bg: '#120f2a', field: '#3b2f78', wall: '#8a7fe0', bumper: '#8a7fe0', cap: '#fff3c4', sling: '#ffd24a', lit: '#fff3c4', unlit: '#2b2358', ramp: '#fff3c4' },
  holiday: { bg: '#2a0f14', field: '#b8323f', wall: '#ffd166', bumper: '#ffffff', cap: '#2f8f4e', sling: '#2f8f4e', lit: '#ffd166', unlit: '#7a1f2b', ramp: '#ffd166' },
};

export function PinballArt({ w, h, look = 'kennel', lit = 0, score }: { w: number; h: number; look?: PinballLook; lit?: number; score?: number | null }) {
  const c = COLORS[look] ?? COLORS.kennel;
  const top = 10;
  const bottom = h - 6;
  const far = 0.62;
  // Table inches to the picture: y up the table shrinks toward the far end.
  const P = (x: number, y: number): [number, number] => {
    const t = y / TABLE.length;
    const k = 1 - (1 - far) * t;
    const sy = bottom - (bottom - top) * (t * (0.75 + 0.25 * t));
    return [w / 2 + (x - 10) * (w / 22) * k, sy];
  };
  const pts = (list: [number, number][]) => list.map(([x, y]) => P(x, y).join(',')).join(' ');
  const scaleAt = (y: number) => (w / 22) * (1 - (1 - far) * (y / TABLE.length));
  return (
    <Svg width={w} height={h}>
      <Rect x={0} y={0} width={w} height={h} fill={c.bg} />
      <Polygon points={pts([[0, 0], [20, 0], [20, 42], [0, 42]])} fill={c.field} stroke={c.wall} strokeWidth={3} />
      {TABLE.walls.map((g, i) => {
        const [x1, y1] = P(g.ax, g.ay);
        const [x2, y2] = P(g.bx, g.by);
        return <Line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={c.wall} strokeWidth={2} strokeLinecap="round" />;
      })}
      <Polygon points={pts([[2.9, 11.2], [2.9, 9.6], [4.7, 8.2]])} fill={c.sling} />
      <Polygon points={pts([[15.7, 11.2], [15.7, 9.6], [13.9, 8.2]])} fill={c.sling} />
      <Polygon
        points={pts([[3.0, 20.3], [2.8, 30], [6, 35.5], [13.5, 35.5], [16.4, 28], [16.9, 12], [16.0, 12], [15.4, 28], [13, 34.2], [6.6, 34.2], [4.0, 29.6], [4.2, 20.3]])}
        fill={c.ramp}
        opacity={0.4}
      />
      {TABLE.bumpers.map((b) => {
        const [x, y] = P(b.x, b.y);
        const r = b.r * scaleAt(b.y);
        return (
          <G key={b.id}>
            <Ellipse cx={x} cy={y + 2} rx={r} ry={r * 0.62} fill="#000" opacity={0.25} />
            <Ellipse cx={x} cy={y} rx={r} ry={r * 0.62} fill={c.bumper} />
            <Ellipse cx={x} cy={y - 1} rx={r * 0.62} ry={r * 0.36} fill={c.cap} />
          </G>
        );
      })}
      {TABLE.targets.map((t) => {
        const [x1, y1] = P(t.ax + 0.15, t.ay);
        const [x2] = P(t.bx - 0.15, t.ay);
        return <Line key={t.id} x1={x1} y1={y1} x2={x2} y2={y1} stroke="#f4ecd8" strokeWidth={3} strokeLinecap="round" />;
      })}
      {(() => {
        const [hx, hy] = P(TABLE.hole.x, TABLE.hole.y);
        const s = scaleAt(TABLE.hole.y);
        return (
          <G>
            <Polygon points={`${hx - 1.2 * s},${hy - 1.6 * s} ${hx},${hy - 2.6 * s} ${hx + 1.2 * s},${hy - 1.6 * s}`} fill="#c0503a" />
            <Rect x={hx - 1.0 * s} y={hy - 1.6 * s} width={2.0 * s} height={1.5 * s} fill="#e2c48e" />
            <Rect x={hx - 0.3 * s} y={hy - 1.1 * s} width={0.6 * s} height={1.0 * s} rx={0.3 * s} fill="#2a1a12" />
          </G>
        );
      })()}
      {'HOUND'.split('').map((ch, i) => {
        const [x, y] = P(TABLE.lanesX[i], TABLE.lanesY);
        const r = 0.75 * scaleAt(TABLE.lanesY);
        const on = i < lit;
        return (
          <G key={ch}>
            <Circle cx={x} cy={y} r={r} fill={on ? c.lit : c.unlit} />
            <SvgText x={x} y={y + r * 0.45} fontSize={r * 1.2} fontWeight="bold" fill={on ? '#1a1208' : c.lit} textAnchor="middle">
              {ch}
            </SvgText>
          </G>
        );
      })}
      {TABLE.flippers.map((f, i) => {
        const a = f.rest;
        const dx = Math.cos(a) * f.length * (f.side > 0 ? 1 : -1);
        const dy = Math.sin(a) * f.length;
        const [x1, y1] = P(f.px, f.py);
        const [x2, y2] = P(f.px + dx, f.py + dy);
        return (
          <G key={i}>
            <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ffffff" strokeWidth={7} strokeLinecap="round" />
            <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#7b6ee0" strokeWidth={4} strokeLinecap="round" />
          </G>
        );
      })}
      {(() => {
        const [x, y] = P(TABLE.shooter.x, TABLE.shooter.y + 0.2);
        return <Circle cx={x} cy={y} r={TABLE.ballR * scaleAt(1) * 0.9} fill="#e8ecf4" />;
      })()}
      {score != null && (
        <G>
          <Rect x={w / 2 - 54} y={2} width={108} height={18} rx={4} fill="#000" />
          <SvgText x={w / 2} y={15} fontSize={12} fontWeight="bold" fill="#ff9b3d" textAnchor="middle">
            {score.toLocaleString()}
          </SvgText>
        </G>
      )}
    </Svg>
  );
}
