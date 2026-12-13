import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { Text } from './Text';

// Rolling on the game itself (Steve, Dec 2026: "I wanted to use my finger
// on the game screen itself"): laid over a lane (Kennel Lanes, Ramp Roll),
// it takes a swipe up as the roll. The ball follows your finger with a
// trail while you drag, and letting go hands the swipe (page points and
// times) to onFlick, which turns it into the ball (swipeToRoll,
// flickToRoll). With onSideways, a drag that starts sideways moves you
// along the line instead (Kennel Lanes' board). With path, the ball's own
// path is drawn while you drag (Kennel Lanes: worked out on the lane from
// the swipe so far), so you see where it'll go before letting go. With
// target, a marker sits where the ball will land, with a label (Ramp Roll's
// live landing marker: the ring it's on, and the wobble's ellipse).
export interface FlickTarget {
  x: number;
  y: number;
  rx: number;
  ry: number;
  label: string;
  color: string;
}

export interface FlickPoint {
  x: number;
  y: number;
  t: number;
}

export function FlickSurface({
  enabled,
  canFlick = true,
  onFlick,
  onSideways,
  onSidewaysStart,
  onDragging,
  ballColor = '#3a2f7a',
  ballRadius = 14,
  hint,
  path,
  target,
}: {
  enabled: boolean;
  // False: only the sideways drag works (Kennel Lanes with the meters on).
  canFlick?: boolean;
  // Page points, and the same points in this view's own pixels.
  onFlick: (points: FlickPoint[], local: FlickPoint[]) => void;
  // The ball's path for the swipe so far, in this view's pixels (null: none).
  path?: (local: FlickPoint[]) => { x: number; y: number }[] | null;
  // dx in pixels since the drag started.
  onSideways?: (dx: number) => void;
  onSidewaysStart?: () => void;
  // While the ball is in your hand: the lane hides its own resting ball.
  onDragging?: (on: boolean) => void;
  ballColor?: string;
  ballRadius?: number;
  hint?: string | null;
  // Where the ball lands for the swipe so far, in this view's pixels.
  target?: (local: FlickPoint[]) => FlickTarget | null;
}) {
  const [trail, setTrail] = useState<{ x: number; y: number }[] | null>(null);
  const [guide, setGuide] = useState<{ x: number; y: number }[] | null>(null);
  const [mark, setMark] = useState<FlickTarget | null>(null);
  const live = useRef({ enabled, canFlick, onFlick, onSideways, onSidewaysStart, onDragging, path, target });
  live.current = { enabled, canFlick, onFlick, onSideways, onSidewaysStart, onDragging, path, target };
  const mode = useRef<'none' | 'roll' | 'side'>('none');
  const points = useRef<FlickPoint[]>([]);
  const local = useRef<FlickPoint[]>([]);
  // This view's place on the page (from the first touch), so every point
  // can be put in its own pixels.
  const origin = useRef({ x: 0, y: 0 });

  const responder = useMemo(() => {
    const finish = () => {
      if (mode.current === 'roll') live.current.onDragging?.(false);
      mode.current = 'none';
      local.current = [];
      setTrail(null);
      setGuide(null);
      setMark(null);
    };
    const add = (pageX: number, pageY: number) => {
      const t = Date.now();
      points.current.push({ x: pageX, y: pageY, t });
      local.current.push({ x: pageX - origin.current.x, y: pageY - origin.current.y, t });
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => live.current.enabled,
      onMoveShouldSetPanResponder: () => live.current.enabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        mode.current = 'none';
        const n = e.nativeEvent;
        origin.current = { x: n.pageX - n.locationX, y: n.pageY - n.locationY };
        points.current = [];
        local.current = [];
        add(n.pageX, n.pageY);
      },
      onPanResponderMove: (e, g) => {
        const l = live.current;
        if (mode.current === 'none') {
          if (l.onSideways && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2) {
            mode.current = 'side';
            l.onSidewaysStart?.();
          } else if (l.canFlick && -g.dy > 10) {
            mode.current = 'roll';
            l.onDragging?.(true);
          }
        }
        if (mode.current === 'side') {
          l.onSideways?.(g.dx);
          return;
        }
        if (mode.current === 'none' && !l.canFlick) return;
        add(e.nativeEvent.pageX, e.nativeEvent.pageY);
        if (mode.current === 'roll') {
          setTrail(local.current.map(({ x, y }) => ({ x, y })));
          if (l.path) setGuide(l.path(local.current));
          if (l.target) setMark(l.target(local.current));
        }
      },
      onPanResponderRelease: (e) => {
        if (mode.current === 'roll') {
          add(e.nativeEvent.pageX, e.nativeEvent.pageY);
          const pts = points.current;
          const loc = local.current;
          finish();
          live.current.onFlick(pts, loc);
          return;
        }
        finish();
      },
      onPanResponderTerminate: finish,
    });
  }, []);

  const last = trail?.[trail.length - 1];
  return (
    <View style={StyleSheet.absoluteFill} {...responder.panHandlers}>
      {trail && last && (
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          {guide && guide.length > 1 && (
            <>
              <Polyline
                points={guide.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                stroke="#1d1846"
                strokeWidth={6}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
                opacity={0.35}
              />
              <Polyline
                points={guide.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                stroke="#ffd23f"
                strokeWidth={3}
                strokeDasharray="8 6"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              <Circle cx={guide[guide.length - 1].x} cy={guide[guide.length - 1].y} r={5} fill="#ffd23f" stroke="#1d1846" strokeWidth={1.5} />
            </>
          )}
          {mark && (
            <>
              <Ellipse cx={mark.x} cy={mark.y} rx={mark.rx + 3} ry={mark.ry + 3} fill="none" stroke="#1d1846" strokeWidth={5} opacity={0.5} />
              <Ellipse cx={mark.x} cy={mark.y} rx={mark.rx} ry={mark.ry} fill={mark.color} fillOpacity={0.28} stroke={mark.color} strokeWidth={3} />
              <Circle cx={mark.x} cy={mark.y} r={4} fill="#ffffff" stroke="#1d1846" strokeWidth={1.5} />
              <Rect x={mark.x - 30} y={mark.y - mark.ry - 32} width={60} height={24} rx={12} fill="#1d1846" opacity={0.9} />
              <SvgText x={mark.x} y={mark.y - mark.ry - 15} fill="#ffffff" fontSize={14} fontWeight="700" textAnchor="middle">
                {mark.label}
              </SvgText>
            </>
          )}
          <Polyline
            points={trail.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            stroke="#ffffff"
            strokeWidth={3}
            strokeDasharray="1 7"
            strokeLinecap="round"
            fill="none"
            opacity={0.85}
          />
          <Circle cx={last.x} cy={last.y} r={ballRadius} fill={ballColor} />
          <Circle cx={last.x - ballRadius * 0.35} cy={last.y - ballRadius * 0.35} r={ballRadius * 0.28} fill="#ffffff" opacity={0.35} />
        </Svg>
      )}
      {enabled && canFlick && !trail && hint ? (
        <View pointerEvents="none" style={styles.hint}>
          <Text style={styles.hintText}>{hint}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 10,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(20,19,32,0.72)',
  },
  hintText: { color: '#ffffff', fontSize: 13 },
});
