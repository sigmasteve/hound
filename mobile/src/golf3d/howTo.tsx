import React from 'react';
import { BarbellIcon, CloudFogIcon, CloudLightningIcon, FlagPennantIcon, GaugeIcon, GolfIcon, HandGrabbingIcon, LightningIcon, SnowflakeIcon, TargetIcon, WavesIcon, WindIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Golf's "How to play" in 3D (0336's card), over the hole. Bump `version`
// when the swing or the putting changes.
const C = '#7b6ee0';
export const GOLF_HOW_TO: HowToGuide = {
  id: 'golf',
  version: 3,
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

// Extreme Golf's (0401): the same swing, and what's different.
const X = '#ff6a3d';
export const GOLF_EXTREME_HOW_TO: HowToGuide = {
  id: 'golf-extreme',
  version: 1,
  title: 'How to play Extreme Golf',
  steps: [
    {
      icon: <LightningIcon size={20} color={X} weight="fill" />,
      text: 'The same swing: pull down for distance, sideways to aim.',
    },
    {
      icon: <WindIcon size={20} color="#3fa9f5" weight="bold" />,
      text: 'The wind gusts before every shot. Into it plays longer.',
    },
    {
      icon: <GaugeIcon size={20} color="#3f9a6b" weight="fill" />,
      text: 'The caddie says what the pin plays like: pull to that.',
    },
    {
      icon: <CloudLightningIcon size={20} color="#9aa6b8" weight="fill" />,
      text: 'A storm halves the roll. Land it closer.',
    },
    {
      icon: <SnowflakeIcon size={20} color="#bfe0ff" weight="bold" />,
      text: 'In snow the ball stops where it lands.',
    },
    {
      icon: <CloudFogIcon size={20} color="#c9ced6" weight="fill" />,
      text: 'Fog hides the pin past 150 yards: trust the map.',
    },
    {
      icon: <WavesIcon size={20} color="#3f8fd6" weight="bold" />,
      text: 'Island greens and creeks: carry them or lay up short.',
    },
  ],
};
