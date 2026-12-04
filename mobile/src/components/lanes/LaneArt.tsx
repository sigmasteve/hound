import React from 'react';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { crowdDots, perspective, project, type Perspective } from '../perspective';
import { PIN_SPOTS, isUp, type LanesFrame } from '../../challenges/lanesApi';

// Kennel Lanes' lane (0313), seen from behind the bowler: the lane runs
// away to the pins, the HOUND sign and the stand behind them, the next
// lanes either side. Everything is in the server's inches (x from the
// middle, + right; y down the lane, the head pin at 720) and goes through
// perspective.ts's project() (L below), so the ball, the pins and a replay
// all line up with the lane.

export const GROUND_HALF = 34; // inches either side of the middle the ground shows
export const HEAD_PIN = 720;
const LANE_HALF = 20.75;
const GUTTER = 25;

export function laneView(w: number, h: number): Perspective {
  return perspective(w, h, { stand: h * 0.25, a: 0.17, b: 0.46, near: 0, gap: h * 0.012, botW: w });
}
// Lane inches to the screen (y from -60 behind the foul line to 780 past the pins).
export function L(v: Perspective, x: number, y: number) {
  return project(v, 0.5 + x / (2 * GROUND_HALF), (780 - y) / 840);
}
export const pxPerIn = (v: Perspective, s: number) => (v.botW * s) / (2 * GROUND_HALF);

const PIN_PATH =
  'M0,-20 C1.6,-20 2.4,-18.6 2.2,-16.8 C2,-15 1.1,-14.2 1.3,-12.8 C1.6,-10.8 3.9,-8.6 3.8,-5.4 C3.7,-2.6 2.9,-0.8 2.2,0 L-2.2,0 C-2.9,-0.8 -3.7,-2.6 -3.8,-5.4 C-3.9,-8.6 -1.6,-10.8 -1.3,-12.8 C-1.1,-14.2 -2,-15 -2.2,-16.8 C-2.4,-18.6 -1.6,-20 0,-20 Z';

export interface MovingPin {
  p: number;
  x: number;
  y: number;
  // 0 upright, 1 lying flat.
  fall: number;
  spin: number;
}

function Pin({ v, x, y, fall = 0, spin = 0, opacity = 1 }: { v: Perspective; x: number; y: number; fall?: number; spin?: number; opacity?: number }) {
  const p = L(v, x, HEAD_PIN + y);
  // 15 in tall, drawn a little big so the far end reads.
  const k = (15 * pxPerIn(v, p.s) * 1.35) / 20;
  return (
    <G opacity={opacity} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${(fall * 90 * (spin >= 0 ? 1 : -1) + spin * 0.2).toFixed(0)}) scale(${k.toFixed(3)})`}>
      <Path d={PIN_PATH} fill="#ffffff" stroke="#c9c6d4" strokeWidth={0.4} />
      <Rect x={-1.6} y={-15.4} width={3.2} height={0.9} fill="#e5484d" />
      <Rect x={-1.5} y={-14.1} width={3} height={0.9} fill="#e5484d" />
    </G>
  );
}

// Your hound from behind, at the line, ready or following through.
function Bowler({ v, x, pose, shirt }: { v: Perspective; x: number; pose: 'ready' | 'throw'; shirt: string }) {
  const p = L(v, x - 6, -34);
  const k = pxPerIn(v, p.s) * 0.17;
  return (
    <G transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${k.toFixed(3)})`}>
      <Ellipse cx={0} cy={0} rx={30} ry={6} fill="#000" opacity={0.25} />
      <Rect x={-18} y={-34} width={13} height={34} rx={5} fill="#2b2a3a" transform={pose === 'throw' ? 'rotate(-14 -12 -17)' : 'rotate(0)'} />
      <Rect x={5} y={-34} width={13} height={34} rx={5} fill="#2b2a3a" />
      <Rect x={-27} y={-86} width={54} height={56} rx={16} fill={shirt} />
      <SvgText x={0} y={-52} textAnchor="middle" fontSize={15} fontWeight="800" fill="#ffffff">
        3
      </SvgText>
      {pose === 'throw' ? (
        <Rect x={22} y={-122} width={12} height={44} rx={6} fill="#d9a96a" transform="rotate(16 28 -80)" />
      ) : (
        <Rect x={21} y={-78} width={12} height={36} rx={6} fill="#d9a96a" />
      )}
      <Rect x={-33} y={-78} width={12} height={34} rx={6} fill="#d9a96a" />
      <Circle cx={0} cy={-102} r={21} fill="#d9a96a" />
      <Path d="M-19,-112 C-28,-104 -28,-86 -20,-82 C-16,-90 -16,-102 -14,-108 Z" fill="#9a6a3a" />
      <Path d="M19,-112 C28,-104 28,-86 20,-82 C16,-90 16,-102 14,-108 Z" fill="#9a6a3a" />
    </G>
  );
}

export function Ball({ v, x, y, heavy }: { v: Perspective; x: number; y: number; heavy?: boolean }) {
  const p = L(v, x, y);
  const r = Math.max(2.4, 4.3 * pxPerIn(v, p.s) * 0.6);
  return (
    <G>
      <Ellipse cx={p.x} cy={p.y} rx={r} ry={r * 0.3} fill="#000" opacity={0.28} />
      <Circle cx={p.x} cy={p.y - r} r={r} fill={heavy ? '#1d1846' : '#3a2f7a'} />
      <Circle cx={p.x - r * 0.35} cy={p.y - r * 1.35} r={r * 0.28} fill="#fff" opacity={0.35} />
    </G>
  );
}

export function LaneArt({
  w,
  h,
  board,
  standing,
  moving,
  ball,
  pose = 'ready',
  heavy,
  guide,
  sign = 'HOUND',
  shirt = '#7b6ee0',
  zoom = 0,
  sponsor,
  leader,
  hideBall,
}: {
  w: number;
  h: number;
  board: number;
  standing: number;
  // Pins on the move (a roll's replay): drawn where they are instead.
  moving?: MovingPin[];
  // The ball, in lane inches; null when it's in your hound's hand.
  ball?: { x: number; y: number } | null;
  pose?: 'ready' | 'throw';
  heavy?: boolean;
  // A faint line from where you stand straight down the lane.
  guide?: boolean;
  sign?: string;
  shirt?: string;
  // 0..1: the camera pushing in on the pins as the ball gets there.
  zoom?: number;
  // A Global's sponsor: on the sign over the pins and painted on the lane.
  sponsor?: { name: string; color: string } | null;
  // The frames board on the wall: who's leading, and their game today.
  leader?: { name: string; total: number; score: number; frames: LanesFrame[]; isMe: boolean } | null;
  // The ball's in your finger (FlickSurface draws it), not your hound's hand.
  hideBall?: boolean;
}) {
  const v = laneView(w, h);
  const bx = (20 - board) * 1.064;
  const quad = (x0: number, x1: number, y0: number, y1: number) =>
    [L(v, x0, y0), L(v, x1, y0), L(v, x1, y1), L(v, x0, y1)].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const a = L(v, x0, y0);
    const b = L(v, x1, y1);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  };
  const movingBy = new Map((moving ?? []).map((m) => [m.p, m]));
  const boardH = v.stand * 0.46;
  const crowdTop = boardH;
  const maskTop = v.stand * 0.68;
  const dots = crowdDots(w, v.stand * 0.22, true).map((d) => ({ ...d, y: crowdTop + d.y }));
  const signText = sign === 'HOUND' && sponsor ? sponsor.name : sign;
  const signW = Math.min(w * 0.62, Math.max(110, signText.length * 9 + 30));
  const signColor = sign === 'HOUND' ? (sponsor?.color ?? '#6a4fd3') : '#ffd24a';
  const signH = (v.y0 - maskTop) * 0.78;
  const byF = new Map((leader?.frames ?? []).map((f) => [f.f, f]));
  const cellW = (w - 24 - 118) / 10;
  // The sponsor's name painted on the lane, between the dots and the arrows.
  const decal = sponsor ? L(v, 0, 330) : null;
  // The camera: scale up around the pin deck and bring it toward the middle.
  // Always a transform, never undefined: react-native-svg on a phone keeps
  // the last one when the prop goes away, so the camera stayed zoomed in
  // after a roll (Steve, Dec 2026).
  let camera = 'translate(0 0) scale(1)';
  if (zoom > 0) {
    const f = L(v, 0, HEAD_PIN + 16);
    const z = zoom * zoom * (3 - 2 * zoom);
    const Z = 1 + 1.6 * z;
    const cx = f.x + (w / 2 - f.x) * z;
    const cy = f.y + (h * 0.5 - f.y) * z;
    camera = `translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${Z.toFixed(3)}) translate(${(-f.x).toFixed(1)} ${(-f.y).toFixed(1)})`;
  }
  return (
    <Svg width={w} height={h}>
      <G transform={camera}>
      <Rect x={0} y={0} width={w} height={h} fill="#262638" />
      {/* The frames board on the wall over the lanes. */}
      <Rect x={6} y={4} width={w - 12} height={boardH - 8} rx={6} fill="#0b0a14" stroke="#4b3cb3" strokeWidth={1.2} />
      <SvgText x={14} y={4 + (boardH - 8) * 0.4} fontSize={9.5} fontWeight="700" fill="#b9b0ef">
        {leader ? (leader.isMe ? 'YOU LEAD' : 'LEADING') : sponsor ? sponsor.name.toUpperCase() : 'KENNEL LANES'}
      </SvgText>
      <SvgText x={14} y={4 + (boardH - 8) * 0.82} fontSize={11} fontWeight="800" fill="#ffd24a">
        {leader ? `${leader.name.slice(0, 12)} ${leader.total}` : 'No games yet'}
      </SvgText>
      {Array.from({ length: 10 }, (_, i) => i + 1).map((f) => {
        const fr = byF.get(f);
        const x = 124 + (f - 1) * cellW;
        return (
          <G key={f}>
            <Rect x={x} y={8} width={cellW - 2} height={boardH - 16} rx={2} fill="#1d1b33" />
            <SvgText x={x + (cellW - 2) / 2} y={8 + (boardH - 16) * 0.45} textAnchor="middle" fontSize={8.5} fontWeight="800" fill="#ffffff">
              {fr ? fr.marks.join('') : ''}
            </SvgText>
            <SvgText x={x + (cellW - 2) / 2} y={8 + (boardH - 16) * 0.9} textAnchor="middle" fontSize={8} fontWeight="700" fill="#ffd24a">
              {fr?.cum != null ? fr.cum : ''}
            </SvgText>
          </G>
        );
      })}
      {dots.map((d, i) => (
        <Circle key={i} cx={d.x} cy={d.y} r={2.1} fill={d.c} opacity={0.85} />
      ))}
      <Rect x={0} y={maskTop} width={w} height={v.y0 - maskTop} fill="#1a1a28" />
      <Rect x={w / 2 - signW / 2} y={maskTop + (v.y0 - maskTop) * 0.1} width={signW} height={signH} rx={5} fill={signColor} />
      <SvgText
        x={w / 2}
        y={maskTop + (v.y0 - maskTop) * 0.1 + signH * 0.7}
        textAnchor="middle"
        fontSize={Math.max(7, Math.min(16, signH * 0.62, (signW - 18) / (signText.length * 0.78)))}
        fontWeight="800"
        letterSpacing={signText.length > 14 ? 0.5 : 1.5}
        fill={sign === 'HOUND' ? '#ffffff' : '#1d1c2b'}
      >
        {signText.toUpperCase()}
      </SvgText>
      {/* The floor: the next lanes, dimmer, then this one's gutters and boards. */}
      <Polygon points={quad(-GROUND_HALF * 2.2, GROUND_HALF * 2.2, -60, 780)} fill="#9c7f55" />
      <Polygon points={quad(-GUTTER, -LANE_HALF, -60, 780)} fill="#3b3a4a" />
      <Polygon points={quad(LANE_HALF, GUTTER, -60, 780)} fill="#3b3a4a" />
      <Polygon points={quad(-LANE_HALF, LANE_HALF, 0, 760)} fill="#e7c48f" />
      <Polygon points={quad(-LANE_HALF, LANE_HALF, 690, 760)} fill="#f6e3c0" />
      <Polygon points={quad(-GUTTER, GUTTER, 760, 780)} fill="#1a1a28" />
      <Polygon points={quad(-LANE_HALF, LANE_HALF, -60, 0)} fill="#d9b98a" />
      {[-15.96, -10.64, -5.32, 5.32, 10.64, 15.96].map((x) => (
        <Line key={x} {...line(x, 0, x, 760)} stroke="#d6b07a" strokeWidth={0.8} />
      ))}
      <Line {...line(-LANE_HALF, 0, LANE_HALF, 0)} stroke="#b7414a" strokeWidth={2} />
      {/* The arrows at 15 ft and the dots at 7 ft. */}
      {[5, 10, 15, 20, 25, 30, 35].map((b) => {
        const x = (20 - b) * 1.064;
        const y = 200 - Math.abs(b - 20) * 4;
        const tip = L(v, x, y + 26);
        const l = L(v, x - 1.3, y);
        const r = L(v, x + 1.3, y);
        const d = L(v, x, 84);
        return (
          <G key={b}>
            <Polygon points={`${tip.x},${tip.y} ${l.x},${l.y} ${r.x},${r.y}`} fill="#9a6a2f" />
            <Circle cx={d.x} cy={d.y} r={1.6} fill="#9a6a2f" />
          </G>
        );
      })}
      {decal && sponsor && (
        <SvgText
          x={decal.x}
          y={decal.y}
          textAnchor="middle"
          fontSize={Math.max(9, 34 * decal.s)}
          fontWeight="800"
          letterSpacing={2}
          fill={sponsor.color}
          opacity={0.7}
          transform={`translate(${decal.x} ${decal.y}) scale(1 0.42) translate(${-decal.x} ${-decal.y})`}
        >
          {sponsor.name.toUpperCase()}
        </SvgText>
      )}
      {guide && <Line {...line(bx, -10, bx, 300)} stroke="#4b3cb3" strokeWidth={1.6} strokeDasharray="3 6" opacity={0.6} />}
      {/* Pins, far to near. */}
      {[7, 8, 9, 10, 4, 5, 6, 2, 3, 1].map((n) => {
        const m = movingBy.get(n);
        if (m) return <Pin key={n} v={v} x={m.x} y={m.y} fall={m.fall} spin={m.spin} />;
        if (!isUp(standing, n)) return null;
        const sp = PIN_SPOTS[n - 1];
        return <Pin key={n} v={v} x={sp.x} y={sp.y} />;
      })}
      {ball && <Ball v={v} x={ball.x} y={ball.y} heavy={heavy} />}
      <Bowler v={v} x={bx} pose={pose} shirt={shirt} />
      {!ball && pose === 'ready' && !hideBall && <Ball v={v} x={bx + 2} y={-40} heavy={heavy} />}
      </G>
    </Svg>
  );
}
