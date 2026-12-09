import React from 'react';
import { ArrowCounterClockwiseIcon, CalendarCheckIcon, FlagPennantIcon, HandGrabbingIcon, TimerIcon, TrophyIcon, WavesIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Putt-Putt's "How to play" (0336's card). Bump `version` when the game changes.
const C = '#7b6ee0';
export const PUTT_HOW_TO: HowToGuide = {
  id: 'puttputt',
  version: 2,
  title: 'How to play Putt-Putt',
  steps: [
    { icon: <HandGrabbingIcon size={20} color={C} weight="fill" />, text: 'Drag back like a slingshot: pull further to hit harder.' },
    { icon: <ArrowCounterClockwiseIcon size={20} color={C} weight="bold" />, text: '⟲ ⟳ turn the view; Above looks down; Whole hole shows all.' },
    { icon: <FlagPennantIcon size={20} color="#e5484d" weight="fill" />, text: 'Rails and posts bounce; sand slows; tunnels carry you through.' },
    { icon: <TimerIcon size={20} color={C} weight="fill" />, text: 'Time the windmill: its blades block the door.' },
    { icon: <WavesIcon size={20} color="#3ba3e0" weight="bold" />, text: 'Water is +1 and back. Too fast and it lips out.' },
    { icon: <CalendarCheckIcon size={20} color={C} weight="fill" />, text: 'First hole each day is free; Move points open more.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'Lowest to par wins. 6 is the most on a hole.' },
  ],
};
