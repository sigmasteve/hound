import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Text } from '../components/Text';
import { font } from '../theme/tokens';
import { LADDER, SQUIRREL } from './rules';

// Pup Up's tiles (the PU1-PU2 mock-up): a picture for each step of your
// hound's ladder, in Hound's lavender, darker as it climbs, then gold for the
// Golden Bone and night for the Moon Hound. Pictures, not numbers.

export const TILE_BG = [
  'transparent',
  '#ece9fb',
  '#ddd7f8',
  '#cbc2f4',
  '#b3a9f3',
  '#9c8fe6',
  '#8371d1',
  '#6d5bc0',
  '#5947a8',
  '#45358f',
  '#2f2470',
  '#f2c24a',
  '#1b1b33',
];
const ink = (level: number) => (level < 4 ? '#2a2350' : level === 11 ? '#5a3d00' : '#ffffff');

const BONE = 'M8 15a4 4 0 0 1 6-5h12a4 4 0 0 1 6 5a4 4 0 0 1 0 10a4 4 0 0 1-6 5H14a4 4 0 0 1-6-5a4 4 0 0 1 0-10z';

export function TileIcon({ level, size }: { level: number; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      {level === SQUIRREL && (
        <>
          <Path d="M27 32c8-2 9-14 2-19c-5-3-9 1-6 5c3 4 2 9-3 11" fill="none" stroke="#c98a3a" strokeWidth={5} strokeLinecap="round" />
          <Ellipse cx={17} cy={26} rx={6} ry={6} fill="#a8743a" />
          <Circle cx={13} cy={17} r={5} fill="#a8743a" />
          <Circle cx={11.5} cy={16} r={1.1} fill="#161826" />
          <Path d="M14 12l1-4 2 4z" fill="#a8743a" />
        </>
      )}
      {level === 1 && (
        <>
          <Circle cx={13} cy={22} r={5} fill="#8a5a2b" />
          <Circle cx={24} cy={17} r={5} fill="#a06a35" />
          <Circle cx={27} cy={27} r={5} fill="#7a4e24" />
        </>
      )}
      {level === 2 && <Path d="M20 31C9 23 8 14 14 11c3-1.5 5 0 6 2c1-2 3-3.5 6-2c6 3 5 12-6 20z" fill="#e0559a" />}
      {level === 3 && (
        <>
          <Rect x={8} y={10} width={24} height={20} rx={6} fill="#d9a35b" />
          <Circle cx={15} cy={17} r={1.6} fill="#8a5a2b" />
          <Circle cx={25} cy={16} r={1.6} fill="#8a5a2b" />
          <Circle cx={20} cy={23} r={1.6} fill="#8a5a2b" />
        </>
      )}
      {level === 4 && <Path d={BONE} fill="#fbf8ef" stroke="#8a7a5a" strokeWidth={1.4} />}
      {level === 5 && (
        <>
          <Circle cx={20} cy={20} r={12} fill="#c7e04a" />
          <Path d="M10 14c6 2 6 10 0 12M30 14c-6 2-6 10 0 12" fill="none" stroke="#ffffff" strokeWidth={2} />
        </>
      )}
      {level === 6 && (
        <>
          <Ellipse cx={20} cy={21} rx={14} ry={8} fill="#ff8a3d" />
          <Ellipse cx={20} cy={19.5} rx={8} ry={4} fill="none" stroke="#ffffff" strokeWidth={1.8} />
        </>
      )}
      {level === 7 && (
        <>
          <Ellipse cx={22} cy={25} rx={11} ry={7} fill="#ffd23f" />
          <Circle cx={14} cy={16} r={6} fill="#ffd23f" />
          <Path d="M7 16l-4 1 4 2z" fill="#ff8a3d" />
          <Circle cx={13} cy={15} r={1.2} fill="#161826" />
        </>
      )}
      {level === 8 && (
        <>
          <Circle cx={12} cy={14} r={6} fill="none" stroke="#ff6b6b" strokeWidth={3} />
          <Path d="M16 18C21 24 26 26 31 31" fill="none" stroke="#ff6b6b" strokeWidth={3} />
          <Rect x={29} y={29} width={6} height={5} rx={1} fill="#d9d9d9" />
        </>
      )}
      {level === 9 && (
        <>
          <Circle cx={20} cy={18} r={10} fill="none" stroke="#3dd6c3" strokeWidth={4} />
          <Circle cx={20} cy={31} r={4.5} fill="#f0c04a" />
        </>
      )}
      {level === 10 && (
        <>
          <Path d="M7 20L20 9l13 11z" fill="#ff5a5a" />
          <Rect x={10} y={20} width={20} height={13} fill="#e8c48a" />
          <Path d="M16 33v-6a4 4 0 0 1 8 0v6z" fill="#161826" />
        </>
      )}
      {level === 11 && (
        <>
          <Path d={BONE} fill="#fff4c2" stroke="#b8860b" strokeWidth={1.6} />
          <Path d="M33 5l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="#ffffff" />
        </>
      )}
      {level >= 12 && (
        <>
          <Path d="M26 7a13 13 0 1 0 8 20A11 11 0 0 1 26 7z" fill="#b3a9f3" />
          <Circle cx={30} cy={10} r={1} fill="#ffffff" />
          <Circle cx={9} cy={8} r={1} fill="#ffffff" />
        </>
      )}
    </Svg>
  );
}

// One tile: its colour, picture and (when there's room) its name.
export function Tile({ level, size, label = true }: { level: number; size: number; label?: boolean }) {
  const squirrel = level === SQUIRREL;
  const name = squirrel ? 'Squirrel!' : LADDER[level] ?? '';
  const showLabel = label && size >= 58;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.18,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: squirrel ? '#363a4c' : TILE_BG[level] ?? '#ece9fb',
        borderBottomWidth: 4,
        borderBottomColor: 'rgba(0,0,0,0.18)',
        ...(level === 11 ? { borderWidth: 2, borderColor: '#ffe58a' } : null),
      }}
    >
      {(level === 11 || level >= 12) && (
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Defs>
            <LinearGradient id="g11" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#ffe58a" />
              <Stop offset="1" stopColor="#e0a92a" />
            </LinearGradient>
            <RadialGradient id="g12" cx="50%" cy="35%" r="70%">
              <Stop offset="0" stopColor="#3a3466" />
              <Stop offset="1" stopColor="#0b0c16" />
            </RadialGradient>
          </Defs>
          <Rect width={size} height={size} fill={level === 11 ? 'url(#g11)' : 'url(#g12)'} />
        </Svg>
      )}
      <TileIcon level={level} size={Math.round(size * (showLabel ? 0.52 : 0.62))} />
      {showLabel && (
        <Text style={{ fontSize: 11, lineHeight: 13, fontFamily: font.heading, color: squirrel ? '#ffd9a8' : ink(level) }} numberOfLines={1}>
          {name}
        </Text>
      )}
    </View>
  );
}
