import React from 'react';
import { BarbellIcon, FlagPennantIcon, GaugeIcon, GolfIcon, HandGrabbingIcon, TargetIcon, WindIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Golf's "How to play" in 3D (0336's card), over the hole. Bump `version`
// when the swing or the putting changes.
const C = '#7b6ee0';
export const GOLF_HOW_TO: HowToGuide = {
  id: 'golf',
  version: 1,
  title: 'How to play Golf',
  steps: [
    {
      icon: <GolfIcon size={20} color={C} weight="fill" />,
      text: 'Your Move points since your last shot are your yards.',
    },
    {
      icon: <HandGrabbingIcon size={20} color={C} weight="fill" />,
      text: 'Pull down on the course for distance, sideways to aim.',
    },
    {
      icon: <GaugeIcon size={20} color="#3f9a6b" weight="fill" />,
      text: 'Swing, then Hit in the middle. Early hooks, late slices.',
    },
    {
      icon: <BarbellIcon size={20} color="#f08a24" weight="fill" />,
      text: 'Workouts are power: add some to hit further and beat the wind.',
    },
    {
      icon: <WindIcon size={20} color="#3fa9f5" weight="bold" />,
      text: 'Watch the wind, the water, the sand and the trees.',
    },
    {
      icon: <TargetIcon size={20} color="#3f9a6b" weight="fill" />,
      text: 'On the green, drag back like a slingshot and let go to putt.',
    },
    {
      icon: <FlagPennantIcon size={20} color="#e0a92e" weight="fill" />,
      text: 'Fewest strokes wins. The green tilts: putts break downhill.',
    },
  ],
};
