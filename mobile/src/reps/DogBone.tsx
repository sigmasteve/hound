import React from 'react';
import { Circle, G, Rect } from 'react-native-svg';

// A dog bone from one point to another (0348): the rep counter's skeleton
// is drawn in Bones, and they fly at the end of a set. Its knobs sit on
// the joints. `t` is the shaft's thickness.
export function DogBone({ x1, y1, x2, y2, t = 7, fill = '#fff4d6', edge = '#5b3b12' }: { x1: number; y1: number; x2: number; y2: number; t?: number; fill?: string; edge?: string }) {
  const L = Math.hypot(x2 - x1, y2 - y1);
  if (L < 1) return null;
  const a = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const r = t * 1.05;
  const off = r * 0.85;
  const knobs = [
    [r * 0.2, -off],
    [r * 0.2, off],
    [L - r * 0.2, -off],
    [L - r * 0.2, off],
  ];
  const sw = Math.max(1.5, t * 0.32);
  return (
    <G transform={`translate(${x1.toFixed(1)} ${y1.toFixed(1)}) rotate(${a.toFixed(1)})`}>
      {knobs.map(([x, y], i) => (
        <Circle key={`o${i}`} cx={x} cy={y} r={r} fill={fill} stroke={edge} strokeWidth={sw} />
      ))}
      <Rect x={r * 0.4} y={-t / 2} width={Math.max(0, L - r * 0.8)} height={t} fill={fill} stroke={edge} strokeWidth={sw} />
      {knobs.map(([x, y], i) => (
        <Circle key={`i${i}`} cx={x} cy={y} r={Math.max(0.5, r - sw * 0.55)} fill={fill} />
      ))}
      <Rect x={r * 0.2} y={-t / 2 + sw * 0.5} width={Math.max(0, L - r * 0.4)} height={Math.max(0.5, t - sw)} fill={fill} />
    </G>
  );
}
