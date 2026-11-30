import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Text } from '../Text';
import { font } from '../../theme/tokens';

// A punt's spin (0300), a vertical slider on the field's right edge: up is
// topspin (it rolls on), down is backspin (it checks up), the middle none.
// It snaps to the middle near it, so leaving it alone means no spin.
export function spinWord(spin: number): string {
  if (spin === 0) return 'No spin';
  const amt = Math.abs(spin) >= 70 ? 'Heavy ' : Math.abs(spin) >= 35 ? '' : 'A little ';
  return `${amt}${spin > 0 ? 'topspin' : 'backspin'}`.replace(/^./, (c) => c.toUpperCase());
}

export function SpinSlider({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const [h, setH] = useState(0);
  const track = useRef({ h: 0 });
  const startV = useRef(0);
  const val = useRef(value);
  val.current = value;
  const dis = useRef(disabled);
  dis.current = disabled;

  const toValue = (v: number) => {
    const c = Math.max(-100, Math.min(100, Math.round(v / 5) * 5));
    return Math.abs(c) < 12 ? 0 : c;
  };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !dis.current,
        onMoveShouldSetPanResponder: () => !dis.current,
        onPanResponderGrant: (e) => {
          startV.current = val.current;
          // A tap on the track jumps there.
          const y = e.nativeEvent.locationY;
          if (track.current.h > 0 && y >= 0 && y <= track.current.h) {
            startV.current = toValue((1 - (2 * y) / track.current.h) * 100);
            onChange(startV.current);
          }
        },
        onPanResponderMove: (_e, g) => {
          if (track.current.h <= 0) return;
          onChange(toValue(startV.current - (g.dy / track.current.h) * 200));
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onChange],
  );
  const onLayout = (e: LayoutChangeEvent) => {
    track.current.h = e.nativeEvent.layout.height;
    setH(e.nativeEvent.layout.height);
  };
  const knobY = h > 0 ? ((100 - value) / 200) * h : 0;
  return (
    <View style={[s.wrap, disabled && { opacity: 0.55 }]} pointerEvents="box-none">
      <Text style={s.end}>Top</Text>
      <View
        style={s.trackBox}
        onLayout={onLayout}
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Spin"
        accessibilityValue={{ text: spinWord(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (disabled) return;
          onChange(toValue(value + (e.nativeEvent.actionName === 'increment' ? 25 : -25)));
        }}
      >
        <View style={s.track} />
        <View style={[s.mid, { top: h / 2 - 1 }]} />
        {h > 0 && (
          <View style={[s.knob, { top: knobY - 13, backgroundColor: value > 0 ? '#ffd24a' : value < 0 ? '#7fd3ff' : '#ffffff' }]}>
            <Text style={s.knobText}>{value > 0 ? '↻' : value < 0 ? '↺' : '•'}</Text>
          </View>
        )}
      </View>
      <Text style={s.end}>Back</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', right: 6, top: '18%', bottom: '14%', width: 44, alignItems: 'center', gap: 16 },
  end: { fontSize: 10.5, fontFamily: font.headingSemibold, color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  trackBox: { flex: 1, width: 44, alignItems: 'center' },
  track: { position: 'absolute', top: 0, bottom: 0, width: 8, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.35)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' },
  mid: { position: 'absolute', width: 20, height: 2, backgroundColor: 'rgba(255,255,255,0.8)' },
  knob: { position: 'absolute', width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#1d2a3a' },
  knobText: { fontSize: 13, color: '#1d2a3a', fontFamily: font.headingSemibold },
});
