import React from 'react';
import {
  ArrowCounterClockwiseIcon,
  BoneIcon,
  CalendarCheckIcon,
  ConfettiIcon,
  FlagPennantIcon,
  HandGrabbingIcon,
  StorefrontIcon,
  TimerIcon,
  TrophyIcon,
  WavesIcon,
} from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Putt-Putt's "How to play" (0336's card). Bump `version` when the game changes.
const C = '#7b6ee0';
export const PUTT_HOW_TO: HowToGuide = {
  id: 'puttputt',
  version: 3,
  title: 'How to play Putt-Putt',
  steps: [
    { icon: <HandGrabbingIcon size={20} color={C} weight="fill" />, text: 'Drag back to putt, harder the further. Back to the circle: no putt.' },
    { icon: <ArrowCounterClockwiseIcon size={20} color={C} weight="bold" />, text: '⟲ ⟳ turn the view; Look around to drag over the hole; ✈ flies it.' },
    { icon: <FlagPennantIcon size={20} color="#e5484d" weight="fill" />, text: 'Rails and posts bounce; sand slows; tunnels carry you through.' },
    { icon: <TimerIcon size={20} color={C} weight="fill" />, text: 'Time the windmill: its blades block the door.' },
    { icon: <WavesIcon size={20} color="#3ba3e0" weight="bold" />, text: 'Water is +1 and back. Too fast and it lips out.' },
    { icon: <CalendarCheckIcon size={20} color={C} weight="fill" />, text: 'First hole each day is free; Move points open more.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'Lowest to par wins. 6 is the most on a hole.' },
  ],
};

// The Party course (0446): its own guide, so Classic players who know the
// game still see this one once.
export const PUTT_PARTY_HOW_TO: HowToGuide = {
  id: 'puttputt_party',
  version: 2,
  title: 'The Party course',
  steps: [
    { icon: <HandGrabbingIcon size={20} color={C} weight="fill" />, text: 'Drag back to putt, harder the further. Back to the circle: no putt.' },
    { icon: <ConfettiIcon size={20} color="#ff5d93" weight="fill" />, text: 'Every other hole is a party hole. Each says what it does.' },
    { icon: <TimerIcon size={20} color={C} weight="fill" />, text: 'Time the goalie and the hydrant, like the windmill.' },
    { icon: <BoneIcon size={20} color="#e0a92e" weight="fill" />, text: 'Roll it gently into the bone tube: a hole in one.' },
    { icon: <WavesIcon size={20} color="#3ba3e0" weight="bold" />, text: 'Water Bowls: the bowl you land in is your score.' },
    { icon: <StorefrontIcon size={20} color={C} weight="fill" />, text: 'A sponsor\'s Global: visit them to do a putt over, 2 a course.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'Still par 51. Lowest to par wins; 6 the most on a hole.' },
  ],
};
