import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path, Polyline, Rect } from 'react-native-svg';
import { HoundArt } from '../kennel/HoundArt';
import { WORLD } from './worldShapes';
import { packAt, routePoints, type LonLat, type WorldStop } from './geo';

// Walk Around the World's flat map (0402; the map of the mock-up's
// "Walk Around the World" row, claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY):
// the countries (worldShapes.ts) on a Miller projection cut at 78°N and
// 56°S, the countries the pack has reached gold, the next one lilac, the
// route walked orange and the rest dotted, a gold dot a stop reached, a
// pulsing ring on the next, and your hound where the pack is. `zoom` moves
// in on a point (the moment a country's reached). Every 2D phone, and the
// card's Map view on 3D ones (the globe is globeWorld.ts).

export const MAP_ASPECT = 196 / 358;
const TOP = 78;
const BOT = -56;
const GOLD = '#f0c24a';
const ORANGE = '#f08a24';
const LILAC = '#a991ff';

const miller = (lat: number) => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * ((Math.max(BOT, Math.min(TOP, lat)) * Math.PI) / 180)));
const Y0 = miller(TOP);
const Y1 = miller(BOT);

// lon/lat → 0..1 across the whole map.
function unit(lon: number, lat: number): [number, number] {
  return [(lon + 180) / 360, (Y0 - miller(lat)) / (Y0 - Y1)];
}

export type MapHound = Omit<React.ComponentProps<typeof HoundArt>, 'size' | 'mood' | 'variant'>;

export interface WorldMapProps {
  width: number;
  stops: WorldStop[];
  total: number;
  // Countries lit gold (their a3), and the next stop's.
  reached: Set<string>;
  next: string | null;
  hound?: MapHound | null;
  // Move in on a point, `scale` times.
  zoom?: { at: LonLat; scale: number; highlight?: string | null } | null;
  colors?: { sea: string; land: string; border: string; reached: string; next: string; route: string };
}

// The globe's daytime colours (globeWorld.ts; Steve, Dec 2026: "it seems
// dark"): a blue sea, green land, the reached countries gold.
const DARK = { sea: '#2c7ccc', land: '#7eac70', border: '#4f7a52', reached: '#f0c040', next: '#b09cf0', route: 'rgba(255,255,255,0.75)' };

export function WorldMap({ width, stops, total, reached, next, hound, zoom, colors = DARK }: WorldMapProps) {
  const W = width;
  const H = Math.round(width * MAP_ASPECT);
  const scale = zoom?.scale ?? 1;
  const [cx, cy] = zoom ? unit(zoom.at.lon, zoom.at.lat) : [0.5, 0.5];
  const P = (lon: number, lat: number): [number, number] => {
    const [u, v] = unit(lon, lat);
    return [(u - cx) * W * scale + W / 2, (v - cy) * H * scale + H / 2];
  };

  // The countries' outlines, worked out once a size and zoom.
  const land = useMemo(() => {
    const out: { a3: string; d: string }[] = [];
    for (const c of WORLD) {
      let d = '';
      for (const r of c.rings) {
        let ring = '';
        let last: [number, number] | null = null;
        let minX = Infinity;
        let maxX = -Infinity;
        for (let i = 0; i < r.length; i += 2) {
          const [x, y] = P(r[i] / 10, r[i + 1] / 10);
          if (last && Math.abs(x - last[0]) + Math.abs(y - last[1]) < 0.6 / Math.max(1, scale / 2)) continue;
          ring += `${ring ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
          last = [x, y];
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
        }
        // Off the picture when zoomed: skip.
        if (!ring || maxX < -20 || minX > W + 20) continue;
        d += ring + 'Z';
      }
      if (d) out.push({ a3: c.a3, d });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, scale, cx, cy]);

  const line = (pts: LonLat[]) => {
    // Broken where it wraps round the date line.
    const segs: string[] = [];
    let cur: [number, number][] = [];
    for (const p of pts) {
      const q = P(p.lon, p.lat);
      if (cur.length && Math.abs(q[0] - cur[cur.length - 1][0]) > (W * scale) / 2) {
        segs.push(cur.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
        cur = [];
      }
      cur.push(q);
    }
    if (cur.length) segs.push(cur.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
    return segs.filter((s) => s.includes(' '));
  };
  const all = useMemo(() => routePoints(stops, 24), [stops]);
  const walked = useMemo(() => routePoints(stops, 24, total), [stops, total]);
  const pack = packAt(stops, total);
  const [px, py] = P(pack.at.lon, pack.at.lat);
  const size = Math.round(Math.max(22, Math.min(34, W * 0.075)) * (zoom ? 1.2 : 1));

  return (
    <View style={{ width: W, height: H, overflow: 'hidden' }}>
      <Svg width={W} height={H}>
        <Rect width={W} height={H} fill={colors.sea} />
        {land.map((c) => (
          <Path
            key={c.a3}
            d={c.d}
            fill={zoom?.highlight === c.a3 ? GOLD : reached.has(c.a3) ? colors.reached : next === c.a3 ? colors.next : colors.land}
            stroke={colors.border}
            strokeWidth={zoom ? 0.8 : 0.4}
          />
        ))}
        {line(all).map((pts, i) => (
          <Polyline key={`a${i}`} points={pts} fill="none" stroke={colors.route} strokeWidth={1.4} strokeDasharray="2 3" />
        ))}
        {line(walked).map((pts, i) => (
          <Polyline key={`w${i}`} points={pts} fill="none" stroke={ORANGE} strokeWidth={zoom ? 3.2 : 2.6} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        <G>
          {stops.slice(0, -1).map((s, i) => {
            const [x, y] = P(s.lon, s.lat);
            if (x < -10 || x > W + 10 || y < -10 || y > H + 10) return null;
            const done = s.at <= total;
            const isNext = !done && i === pack.leg + 1;
            if (isNext)
              return (
                <G key={s.no}>
                  <Circle cx={x} cy={y} r={8} fill="none" stroke="#ffffff" strokeWidth={1.5} opacity={0.8} />
                  <Circle cx={x} cy={y} r={4} fill={LILAC} stroke="#ffffff" strokeWidth={1.5} />
                </G>
              );
            return <Circle key={s.no} cx={x} cy={y} r={done ? 4 : 3} fill={done ? GOLD : '#ffffff'} stroke={done ? '#8a6410' : '#3c5a8a'} strokeWidth={done ? 1.5 : 1} />;
          })}
        </G>
        {!hound && <DrawnHound x={px} y={py - 6} s={size / 26} />}
      </Svg>
      {hound && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: px - size / 2,
            top: py - size - 2,
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: ORANGE,
            borderWidth: 2,
            borderColor: '#fff',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          <HoundArt {...hound} mood="happy" variant="avatar" size={size - 4} animate={false} />
        </View>
      )}
    </View>
  );
}

// A hound's head in a ring, when there's no look to draw.
function DrawnHound({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <G transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(2)})`}>
      <Circle cx={0} cy={-2} r={11} fill={ORANGE} stroke="#fff" strokeWidth={2} />
      <Circle cx={0} cy={-1} r={6.5} fill="#f6c58a" />
      <Circle cx={-2.4} cy={-2.5} r={1} fill="#1b1d29" />
      <Circle cx={2.4} cy={-2.5} r={1} fill="#1b1d29" />
      <Circle cx={0} cy={0.6} r={1.3} fill="#1b1d29" />
    </G>
  );
}
