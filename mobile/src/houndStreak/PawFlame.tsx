import React from 'react';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Stop } from 'react-native-svg';

// The Hound streak's mark: a flame with a paw in it, so it never reads as one
// of the 🔥s the fasting, pair and Sniff streaks use. Solid once today is
// kept, outlined while it isn't.
export const STREAK_ORANGE = '#ff8a3d';
const FLAME = 'M20 3c2 6 9 9 11 17 2 9-4 17-11 17S7 29 9 20c1-5 4-7 5-11 1 3 2 5 4 6 0-4 0-8 2-12z';

export function PawFlame({ size = 18, solid = true, glow = false, ink = '#161826' }: { size?: number; solid?: boolean; glow?: boolean; ink?: string }) {
  const paw = solid ? ink : STREAK_ORANGE;
  const id = solid ? 'pfSolid' : 'pfLine';
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#ffc35a" />
          <Stop offset="1" stopColor="#ff7a2e" />
        </LinearGradient>
      </Defs>
      {glow && <Circle cx={20} cy={24} r={18} fill={STREAK_ORANGE} opacity={0.22} />}
      <Path d={FLAME} fill={solid ? `url(#${id})` : 'none'} stroke={STREAK_ORANGE} strokeWidth={2.4} strokeLinejoin="round" />
      <Ellipse cx={20} cy={29} rx={4.6} ry={3.8} fill={paw} />
      <Circle cx={14.6} cy={23.6} r={1.9} fill={paw} />
      <Circle cx={18.2} cy={20.8} r={1.9} fill={paw} />
      <Circle cx={21.8} cy={20.8} r={1.9} fill={paw} />
      <Circle cx={25.4} cy={23.6} r={1.9} fill={paw} />
    </Svg>
  );
}
