import React from 'react';
import { CalendarCheckIcon, CrosshairIcon, GolfIcon, HandTapIcon, LightningIcon, StarIcon, UsersThreeIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Hound Range's "How to play" (0336's card), shown over the range while
// ready to hit. Bump `version` when the game changes.
const C = '#2f9e6b';
export const RANGE_HOW_TO: HowToGuide = {
  id: 'range',
  version: 1,
  title: 'How to play Hound Range',
  steps: [
    { icon: <GolfIcon size={20} color={C} weight="fill" />, text: 'Pick a club, then drag on the range to where it should stop.' },
    { icon: <HandTapIcon size={20} color="#3f8ee8" weight="fill" />, text: 'Hold Swing and let go in the green. Off it: short and wide.' },
    { icon: <CrosshairIcon size={20} color="#e4558f" weight="fill" />, text: 'Bullseye ×3, middle ×2. Farther targets are worth more.' },
    { icon: <CalendarCheckIcon size={20} color={C} weight="fill" />, text: 'A new game each day, the same for everyone. Watch the wind.' },
    { icon: <LightningIcon size={20} color="#f08a24" weight="fill" />, text: '6 balls free, +2 per 1,500 Move points. Strength: Power.' },
    { icon: <StarIcon size={20} color="#e0a92e" weight="fill" />, text: 'One golden ball a day scores ×3 wherever it lands.' },
    { icon: <UsersThreeIcon size={20} color="#8b6fd6" weight="fill" />, text: 'Open a bay: up to 4 friends ranked together.' },
  ],
};
