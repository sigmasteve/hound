import React, { useMemo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { centerAt } from './GolfHole';
import type { GolfHole as Hole, GolfSpot } from '../challenges/golfApi';

// The hole from above (Steve, Dec 2026, in 3D Golf: "what happened to the
// mini-map that shows the length of the course, right now I'm not sure what
// I'm looking at"): the 3D camera stands behind the ball, so the hole's
// shape and length are lost; this map in the corner shows all of it, tee at
// the bottom and green at the top. The fairway along its bend, the
// hazards, out of bounds, the green and the pin, a tick every 100 yards,
// your ball, and where the shot you've lined up lands. Tap to make it big.

const HAZ: Record<string, string> = { water: '#3f8fd6', bunker: '#ecd9a0', trees: '#2b5f34', waste: '#c9b07a' };
// An edge on each, so water and sand tell apart even small (Steve, Dec 2026:
// "it's hard to see if it's water or sand traps on the mini-map").
const HAZ_EDGE: Record<string, string> = { water: '#16508e', bunker: '#a8863e', trees: '#183d20', waste: '#8a7240' };

export function GolfHoleMap({
  hole,
  ball,
  plan,
  big,
  onToggle,
  fog,
}: {
  hole: Hole;
  ball: GolfSpot;
  plan: { to: GolfSpot; putt: boolean } | null;
  big: boolean;
  onToggle: () => void;
  // Extreme Golf's fog (0401): past 150 yards from the ball is hidden (the
  // pin, the green and hazards out there), as in the 3D view.
  fog?: boolean;
}) {
  const W = big ? 150 : 64;
  const H = big ? 320 : 150;
  const pad = big ? 10 : 6;
  const g = useMemo(() => {
    const top = Math.max(hole.length, hole.green.d + hole.green.r) + 12;
    const bottom = -12;
    const half = Math.max(hole.ob || 40, hole.fairwayW / 2 + 15, ...hole.hazards.map((z) => Math.abs(z.lat) + z.rl + 4), Math.abs(hole.pin.lat) + 10);
    // One scale both ways, so the hole keeps its shape.
    const k = Math.min((H - pad * 2) / (top - bottom), (W - pad * 2) / (half * 2));
    const P = (d: number, lat: number) => ({ x: W / 2 + lat * k, y: H - pad - (d - bottom) * k });
    const steps = 24;
    const left: string[] = [];
    const right: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const d = hole.fairwayFrom + ((hole.fairwayTo - hole.fairwayFrom) * i) / steps;
      const c = centerAt(hole, d);
      const a = P(d, c - hole.fairwayW / 2);
      const b = P(d, c + hole.fairwayW / 2);
      left.push(`${a.x.toFixed(1)} ${a.y.toFixed(1)}`);
      right.unshift(`${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
    }
    const fairway = `M ${left.join(' L ')} L ${right.join(' L ')} Z`;
    return { k, P, fairway, half };
  }, [hole, W, H, pad]);
  const { k, P } = g;
  const tee = P(0, centerAt(hole, 0));
  const green = P(hole.green.d, hole.green.lat);
  const pin = P(hole.pin.d, hole.pin.lat);
  const b = P(ball.d, ball.lat);
  const to = plan ? P(plan.to.d, plan.to.lat) : null;
  const obL = P(0, -g.half).x;
  const obR = P(0, g.half).x;
  const ticks: number[] = [];
  for (let d = 100; d < hole.length; d += 100) ticks.push(d);
  // Fog: clear round the ball out to 150 yards, then a soft edge into thick grey.
  const FOG_YD = 150;
  const fogIn = FOG_YD * k;
  const fogR = fogIn + (big ? 14 : 8);
  const pinHidden = !!fog && Math.hypot(hole.pin.d - ball.d, hole.pin.lat - ball.lat) > FOG_YD;

  return (
    <Pressable
      onPress={onToggle}
      style={[styles.box, { width: W, height: H }]}
      accessibilityRole="button"
      accessibilityLabel={`The hole from above: ${Math.round(hole.length)} yards, your ball ${Math.round(Math.hypot(hole.pin.d - ball.d, hole.pin.lat - ball.lat))} yards from the pin. ${big ? 'Tap to make it small' : 'Tap to make it bigger'}`}
    >
      <Svg width={W} height={H}>
        {fog ? (
          <Defs>
            <RadialGradient id="mapFog" cx={b.x} cy={b.y} r={fogR} fx={b.x} fy={b.y} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor="#d4d8de" stopOpacity="0" />
              <Stop offset={String(Math.min(0.99, fogIn / fogR))} stopColor="#d4d8de" stopOpacity="0" />
              <Stop offset="1" stopColor="#d4d8de" stopOpacity="0.88" />
            </RadialGradient>
          </Defs>
        ) : null}
        <Rect x={0} y={0} width={W} height={H} fill="#3e7a3f" />
        {hole.ob > 0 && (
          <G opacity={0.7}>
            <Line x1={obL} y1={0} x2={obL} y2={H} stroke="#ffffff" strokeWidth={1} strokeDasharray="3 3" />
            <Line x1={obR} y1={0} x2={obR} y2={H} stroke="#ffffff" strokeWidth={1} strokeDasharray="3 3" />
          </G>
        )}
        <Path d={g.fairway} fill="#6cb456" />
        {hole.hazards.map((z, i) => {
          const c = P(z.d, z.lat);
          return <Ellipse key={i} cx={c.x} cy={c.y} rx={Math.max(2.5, z.rl * k)} ry={Math.max(2.5, z.rd * k)} fill={HAZ[z.type] ?? '#888'} stroke={HAZ_EDGE[z.type] ?? '#555'} strokeWidth={big ? 1.4 : 1} />;
        })}
        <Circle cx={green.x} cy={green.y} r={Math.max(3, hole.green.r * k)} fill="#8fd47a" stroke="#4f9a44" strokeWidth={0.8} />
        <Rect x={tee.x - 4} y={tee.y - 3} width={8} height={6} rx={1} fill="#9fd88c" />
        {ticks.map((d) => {
          const c = P(d, centerAt(hole, d));
          return (
            <G key={d}>
              <Line x1={c.x - 5} y1={c.y} x2={c.x + 5} y2={c.y} stroke="#ffffff" strokeOpacity={0.75} strokeWidth={1} />
              {big && (
                <SvgText x={c.x + 8} y={c.y + 3} fontSize={9} fill="#ffffff" fillOpacity={0.85}>
                  {d}
                </SvgText>
              )}
            </G>
          );
        })}
        {fog ? <Rect x={0} y={0} width={W} height={H} fill="url(#mapFog)" /> : null}
        {to && (
          <G>
            <Line x1={b.x} y1={b.y} x2={to.x} y2={to.y} stroke="#fff27a" strokeWidth={big ? 2 : 1.5} strokeDasharray={plan?.putt ? undefined : '3 2'} />
            <Circle cx={to.x} cy={to.y} r={big ? 4 : 3} fill="none" stroke="#fff27a" strokeWidth={1.5} />
          </G>
        )}
        {!pinHidden && (
          <>
            <Line x1={pin.x} y1={pin.y} x2={pin.x} y2={pin.y - (big ? 12 : 8)} stroke="#ffffff" strokeWidth={1} />
            <Path d={`M ${pin.x} ${pin.y - (big ? 12 : 8)} l ${big ? 7 : 5} 2 l ${big ? -7 : -5} 2 Z`} fill="#e5484d" />
          </>
        )}
        <Circle cx={b.x} cy={b.y} r={big ? 4 : 3} fill="#ffffff" stroke="#1c2430" strokeWidth={1.2} />
        <SvgText x={W - 4} y={11} fontSize={big ? 11 : 9} fontWeight="700" fill="#ffffff" textAnchor="end">
          {`${Math.round(hole.length)}`}
        </SvgText>
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)' },
});
