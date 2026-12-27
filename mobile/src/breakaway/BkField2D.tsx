import React, { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Ellipse, G, Line, Path, Rect } from 'react-native-svg';
import { perspective } from '../components/perspective';
import { at, FieldArt, ME, THEM, type FieldView } from '../components/football/FootballArt';
import { Burst, Player, Swirl } from '../components/football/BreakawayRun';
import { LENGTH } from '../challenges/breakawayRun';
import type { BkView } from './useBkRun';

// Breakaway's field in 2D, for builds before 1.3.0 (and anyone who turns
// 3D off): Punt, Pass & Kick's run (FootballArt's field, every point
// through project()), with the standalone game's water bottles, its two
// blockers in gold and the tacklers who dive low (a ring on the ground
// under them: hurdle those). Drawn from useBkRun's view each frame.

export const FIELD0 = 40; // run yard 0 is your own 30
const BEHIND = 2.5;
const AHEAD = 25;
const BURST_MS = 800;
export const BLOCKER = '#e0b04a';
export const BOTTLE = '#3fa9f5';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function BkField2D({ w, h, v: view }: { w: number; h: number; v: BkView }) {
  const p0 = useMemo(() => perspective(w, h, { stand: h * 0.15, gap: h * 0.012, near: 0, botW: w * 1.1, a: 0.3, b: 0.3 }), [w, h]);
  const { pos, s, end, now, phase } = view;
  // 5 lanes, or 7 on rules v2 (0465).
  const LANES = view.rules.lanes;
  const laneX = (lane: number) => (lane + 0.5) / LANES;
  const cam = Math.min(pos, LENGTH + 13 - AHEAD);
  const f: FieldView = { v: p0, from: FIELD0 + cam - BEHIND, to: FIELD0 + cam + AHEAD };
  const unit = h / 230;
  const lane = s.lane;
  const tackledBy = end?.end === 'tackled' ? s.tacklers.find((t) => t.y === end.yards && !t.broken && t.lane === lane) : undefined;
  const inView = (yard: number) => yard >= f.from - 1 && yard <= f.to;

  type Item = { yard: number; node: React.ReactNode };
  const items: Item[] = [];
  const bursts: React.ReactNode[] = [];

  // Water bottles: blue, a white cap, standing on the turf; gone with a
  // pop once taken.
  s.bottles.forEach((b, i) => {
    const yard = FIELD0 + b.y;
    if (!inView(yard)) return;
    const age = view.takenAt[i] != null ? now - view.takenAt[i] : -1;
    if (age > 350) return;
    const p = at(f, yard, laneX(b.lane));
    const k = p.s * unit;
    const up = age >= 0 ? (age / 350) * 18 * k : 0;
    const o = age >= 0 ? 1 - age / 350 : 1;
    items.push({
      yard,
      node: (
        <G key={`b${i}`} opacity={o}>
          <Ellipse cx={p.x} cy={p.y} rx={6 * k} ry={2 * k} fill="#000" opacity={0.25} />
          <Rect x={p.x - 4.5 * k} y={p.y - 17 * k - up} width={9 * k} height={16 * k} rx={3 * k} fill={BOTTLE} stroke="#0b5c99" strokeWidth={0.8 * k} />
          <Rect x={p.x - 4.5 * k} y={p.y - 11 * k - up} width={9 * k} height={4 * k} fill="#ffffff" opacity={0.85} />
          <Rect x={p.x - 2.2 * k} y={p.y - 21 * k - up} width={4.4 * k} height={4 * k} rx={1 * k} fill="#ffffff" />
        </G>
      ),
    });
  });

  // Tacklers.
  s.tacklers.forEach((t, i) => {
    const yard = FIELD0 + t.y;
    if (!inView(yard)) return;
    const slide = t.reactedAt == null ? 1 : clamp((pos - t.reactedAt) / 1.1, 0, 1);
    let x = laneX(t.from + (t.lane - t.from) * slide);
    const since = pos - t.y;
    const near = t.y - pos;
    let fall = 0;
    if (t.broken && since > 0) {
      fall = clamp(since / 1.2, 0, 1);
      x += (x >= laneX(view.shownLane) ? 1 : -1) * 0.1 * fall;
    }
    const diving = t.dive && !t.broken && near < 2 && phase !== 'ready';
    const p = at(f, yard, x);
    const k = p.s * unit;
    const age = view.beatenAt[i] != null ? now - view.beatenAt[i] : Infinity;
    if (t.broken && age < BURST_MS) {
      const rp = at(f, FIELD0 + pos, laneX(view.shownLane));
      const rk = rp.s * unit;
      bursts.push(
        t.broken === 'spin' || t.broken === 'stiff' ? (
          <Burst key={`x${i}`} x={(rp.x + p.x) / 2} y={rp.y - 28 * rk} k={rk} how={t.broken} fade={age / BURST_MS} />
        ) : (
          <Burst key={`x${i}`} x={(rp.x + p.x) / 2} y={rp.y - 28 * rk} k={rk} how="stiff" fade={age / BURST_MS} />
        ),
      );
    }
    items.push({
      yard,
      node: (
        <G key={`t${i}`}>
          {t.dive && !t.broken && (
            // The ring that says this one dives low: hurdle him.
            <Ellipse cx={p.x} cy={p.y} rx={15 * k} ry={5 * k} fill="none" stroke="#8fe3ff" strokeWidth={2 * k} opacity={0.9} />
          )}
          <Player
            x={p.x}
            y={p.y}
            k={k}
            jersey={THEM}
            helmet="#e8e8e8"
            num={String(((i * 37) % 60) + 20)}
            fall={diving ? 0.55 : fall}
            arms={t === tackledBy || diving ? 'wrap' : 'out'}
            lean={t === tackledBy ? 1 : 0}
          />
        </G>
      ),
    });
  });

  // The blockers: out in front of you in their lanes, holding up at the
  // next tackler in their lane; once one makes his block he stays with it.
  s.blockers.forEach((b, i) => {
    let y: number;
    if (b.usedAt != null) y = b.usedAt - 0.4;
    else {
      const next = s.tacklers.filter((t) => t.lane === b.lane && !t.broken && t.y > pos).sort((a, c) => a.y - c.y)[0];
      y = Math.min(pos + 3.5, next ? next.y - 1.1 : pos + 3.5);
      if (phase === 'ready') y = 3;
    }
    const yard = FIELD0 + y;
    if (!inView(yard)) return;
    const p = at(f, yard, laneX(b.lane));
    const k = p.s * unit;
    const stride = phase === 'run' && b.usedAt == null ? Math.sin(pos * Math.PI * 1.6 + i) : 0;
    items.push({
      yard,
      node: <G key={`k${i}`}>{<Player x={p.x} y={p.y} k={k} jersey={BLOCKER} helmet={BLOCKER} num={i ? '64' : '71'} stride={stride} lean={b.usedAt != null ? 1 : 0} arms={b.usedAt != null ? 'wrap' : 'out'} />}</G>,
    });
  });

  // You.
  const ry = FIELD0 + pos;
  const rp = at(f, ry, laneX(view.shownLane));
  const rk = rp.s * unit * 1.08;
  const lift = view.hurdling >= 0 ? Math.sin(clamp(view.hurdling, 0, 1) * Math.PI) * 22 * rk : 0;
  const stride = view.hurdling >= 0 ? 0.9 : phase === 'run' || (end?.end === 'td' && pos < LENGTH + 4) ? Math.sin(pos * Math.PI * 1.6) : 0;
  items.push({
    yard: ry - 0.01,
    node: (
      <G key="me">
        {lift > 0 && <Ellipse cx={rp.x + 3 * rk} cy={rp.y} rx={14 * rk} ry={4 * rk} fill="#000" opacity={0.2} />}
        {view.spinning && <Swirl x={rp.x} y={rp.y - 24 * rk - lift} k={rk} turn={pos * 260} />}
        <Player
          x={rp.x}
          y={rp.y - lift}
          k={rk}
          jersey={ME}
          helmet={ME}
          num="22"
          ball
          stride={stride}
          fall={end?.end === 'tackled' ? 0.8 : 0}
          arms={end?.end === 'td' ? 'up' : 'ball'}
        />
      </G>
    ),
  });
  items.sort((a, b) => b.yard - a.yard);

  const guides = Array.from({ length: LANES - 1 }, (_, i) => i + 1).map((l) => {
    const a = at(f, Math.max(f.from, FIELD0 - 10), l / LANES);
    const b = at(f, Math.min(f.to, FIELD0 + LENGTH), l / LANES);
    return <Line key={l} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#ffffff" strokeWidth={1} strokeDasharray="2 6" opacity={0.22} />;
  });

  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
      <Rect x={0} y={0} width={w} height={h} fill="#2a6f37" />
      <FieldArt f={f} />
      {guides}
      {items.map((it) => it.node)}
      {bursts}
    </Svg>
  );
}

// A bottle for legends and the screen's kit row.
export function BottleIcon({ size = 14 }: { size?: number }) {
  const k = size / 22;
  return (
    <Svg width={size * 0.6} height={size}>
      <Rect x={1 * k} y={5 * k} width={11 * k} height={16 * k} rx={3 * k} fill={BOTTLE} />
      <Rect x={1 * k} y={11 * k} width={11 * k} height={4 * k} fill="#ffffff" opacity={0.85} />
      <Path d={`M${4 * k},${1 * k} h${5 * k} v${4 * k} h${-5 * k} z`} fill="#ffffff" stroke={BOTTLE} strokeWidth={0.6} />
    </Svg>
  );
}
