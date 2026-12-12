import React from 'react';
import { ArrowFatUpIcon, BasketballIcon, CoinsIcon, FireIcon, HandTapIcon, TimerIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// The 3-Point Contest's "How to play" (0336's card). Bump `version` when the
// game changes. The shooting is H-O-R-S-E's (the meter, or a flick up the
// court), in the same words, as "Similar games play the same" asks.
const C = '#f08a24';
export const THREEPT_HOW_TO: HowToGuide = {
  id: 'threept',
  version: 1,
  title: 'How to play the 3-Point Contest',
  steps: [
    { icon: <TimerIcon size={20} color={C} weight="fill" />, text: '5 racks round the arc, 5 balls each, 60 seconds.' },
    { icon: <HandTapIcon size={20} color="#7b6ee0" weight="fill" />, text: 'Meter: tap Release! in the green. Dark green swishes.' },
    { icon: <ArrowFatUpIcon size={20} color="#7b6ee0" weight="fill" />, text: 'Swipe: flick up on the court, firmer from farther out.' },
    { icon: <CoinsIcon size={20} color="#e0a92e" weight="fill" />, text: 'Gold money balls are worth 2. Pick a money rack: all gold.' },
    { icon: <FireIcon size={20} color="#e05b5b" weight="fill" />, text: 'Move points open more rounds, Hot hand and Fresh legs.' },
    { icon: <BasketballIcon size={20} color={C} weight="fill" />, text: 'Your best round each day counts. The most over the days wins.' },
  ],
};
