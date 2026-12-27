import React from 'react';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';

// The wrapped gift your hound hands you: lavender paper, a gold ribbon.
export function GiftArt({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Ellipse cx={24} cy={45} rx={17} ry={3} fill="rgba(0,0,0,0.25)" />
      <Rect x={8} y={20} width={32} height={24} rx={3} fill="#8371d1" />
      <Rect x={6} y={14} width={36} height={9} rx={3} fill="#9d8ee6" />
      <Rect x={21} y={14} width={6} height={30} fill="#f3c74a" />
      <Path d="M24 14 C16 4 9 8 13 13 C15 15 20 15 24 14 Z" fill="#f3c74a" stroke="#c99a2e" strokeWidth={1} />
      <Path d="M24 14 C32 4 39 8 35 13 C33 15 28 15 24 14 Z" fill="#f3c74a" stroke="#c99a2e" strokeWidth={1} />
      <Circle cx={24} cy={14} r={2.6} fill="#c99a2e" />
    </Svg>
  );
}
