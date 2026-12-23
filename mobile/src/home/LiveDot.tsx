import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, View } from 'react-native';

// The dot on a ring while something is going (a recording, Just stretch):
// red and gently pulsing, amber and still while paused.
export function LiveDot({ paused, size = 12, ring }: { paused: boolean; size?: number; ring?: string }) {
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (paused) {
      a.setValue(1);
      return;
    }
    let loop: Animated.CompositeAnimation | null = null;
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((still) => {
        if (!live || still) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(a, { toValue: 0.35, duration: 900, useNativeDriver: true }),
            Animated.timing(a, { toValue: 1, duration: 900, useNativeDriver: true }),
          ]),
        );
        loop.start();
      });
    return () => {
      live = false;
      loop?.stop();
    };
  }, [paused, a]);
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: paused ? '#e0a94f' : '#d6453d',
          borderWidth: ring ? 2 : 0,
          borderColor: ring,
          opacity: a,
        }}
      />
    </View>
  );
}
