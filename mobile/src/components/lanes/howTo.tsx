import React from 'react';
import { ArrowsLeftRightIcon, BarbellIcon, CalendarCheckIcon, ChartBarIcon, HandSwipeRightIcon, TargetIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../HowToPlay';

// Kennel Lanes' "How to play" (0336's card). Bump `version` when the game changes.
const C = '#7b6ee0';
export const LANES_HOW_TO: HowToGuide = {
  id: 'lanes',
  version: 2,
  title: 'How to play Kennel Lanes',
  steps: [
    { icon: <ArrowsLeftRightIcon size={20} color={C} weight="bold" />, text: 'Drag sideways on the lane (or ‹ ›) to pick where you stand.' },
    { icon: <HandSwipeRightIcon size={20} color={C} weight="fill" />, text: 'Swipe the ball to where you want it. The yellow line shows its path.' },
    { icon: <TargetIcon size={20} color="#e5484d" weight="fill" />, text: 'Curve your swipe to hook. Aim for the pocket beside the head pin.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: '10 frames a day, scored like real bowling.' },
    { icon: <CalendarCheckIcon size={20} color={C} weight="fill" />, text: 'Move points open frames: 3 a day, then 1 per 1,000.' },
    { icon: <BarbellIcon size={20} color={C} weight="fill" />, text: 'Strength Move points earn the heavy ball; cardio, a steady hand.' },
    { icon: <ChartBarIcon size={20} color={C} weight="fill" />, text: 'The board over the pins shows today’s leader.' },
  ],
};
