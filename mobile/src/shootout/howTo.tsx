import React from 'react';
import { ArrowCounterClockwiseIcon, EyeIcon, GaugeIcon, HandSwipeRightIcon, SoccerBallIcon, StarIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// The Hound Shootout's "How to play" in 3D (0336's card), over the goal.
// Bump `version` when the kicking changes (shoot3d.ts, shootout_kick).
const C = '#7b6ee0';
export const SHOOTOUT_HOW_TO: HowToGuide = {
  id: 'shootout',
  version: 1,
  title: 'How to play the Shootout',
  steps: [
    {
      icon: <HandSwipeRightIcon size={20} color={C} weight="fill" />,
      text: 'Swipe the ball toward the goal: the way you swipe is where it goes.',
    },
    {
      icon: <SoccerBallIcon size={20} color={C} weight="fill" />,
      text: 'A longer swipe goes high. The top corners count 2.',
    },
    {
      icon: <GaugeIcon size={20} color="#3f9a6b" weight="fill" />,
      text: 'Swipe firmly: too soft and the keeper holds it, too hard goes over.',
    },
    {
      icon: <EyeIcon size={20} color="#e0a92e" weight="fill" />,
      text: 'The keeper reads your last 10 kicks, so mix it up.',
    },
    {
      icon: <StarIcon size={20} color="#e0a92e" weight="fill" />,
      text: 'The golden ball counts double.',
    },
    {
      icon: <ArrowCounterClockwiseIcon size={20} color={C} weight="bold" />,
      text: 'Watch goals and saves again with Replay. Prefer the meter? Kick with.',
    },
    {
      icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />,
      text: 'Every 1,000 Move points is a kick. Most points wins the week.',
    },
  ],
};
