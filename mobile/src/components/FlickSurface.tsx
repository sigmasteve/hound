import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { Text } from './Text';

// Rolling on the game itself (Steve, Dec 2026: "I wanted to use my finger
// on the game screen itself"): laid over a lane (Kennel Lanes, Ramp Roll),
// it takes a swipe up as the roll. The ball follows your finger with a
// trail while you drag, and letting go hands the swipe (page points and
// times) to onFlick, which turns it into the ball (swipeToRoll,
// flickToRoll). With onSideways, a drag that starts sideways moves you
// along the line instead (Kennel Lanes' board).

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
}: {
  enabled: boolean;
  // False: only the sideways drag works (Kennel Lanes with the meters on).
  canFlick?: boolean;
  onFlick: (points: FlickPoint[]) => void;
  // dx in pixels since the drag started.
  onSideways?: (dx: number) => void;
  onSidewaysStart?: () => void;
  // While the ball is in your hand: the lane hides its own resting ball.
  onDragging?: (on: boolean) => void;
  ballColor?: string;
  ballRadius?: number;
  hint?: string | null;
}) {
  const [trail, setTrail] = useState<{ x: number; y: number }[] | null>(null);
  const live = useRef({ enabled, canFlick, onFlick, onSideways, onSidewaysStart, onDragging });
  live.current = { enabled, canFlick, onFlick, onSideways, onSidewaysStart, onDragging };
  const mode = useRef<'none' | 'roll' | 'side'>('none');
  const points = useRef<FlickPoint[]>([]);
  const local = useRef<{ x: number; y: number }[]>([]);

  const responder = useMemo(() => {
    const finish = () => {
      if (mode.current === 'roll') live.current.onDragging?.(false);
      mode.current = 'none';
      local.current = [];
      setTrail(null);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => live.current.enabled,
      onMoveShouldSetPanResponder: () => live.current.enabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        mode.current = 'none';
        points.current = [{ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, t: Date.now() }];
        local.current = [{ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }];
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
        points.current.push({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, t: Date.now() });
        local.current.push({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY });
        if (mode.current === 'roll') setTrail([...local.current]);
      },
      onPanResponderRelease: (e) => {
        if (mode.current === 'roll') {
          points.current.push({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, t: Date.now() });
          const pts = points.current;
          finish();
          live.current.onFlick(pts);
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
