import React from 'react';
import { BaseballIcon, CrosshairIcon, HandTapIcon, LightningIcon, ShieldIcon, TargetIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Cricket Nets' "How to play" (0336's card). Bump `version` when the game
// changes. The controls are team Cricket's (CricketPlayScreen), the same
// words, as the "Similar games play the same" rule asks.
const C = '#2f9e5b';
export const NETS_HOW_TO: HowToGuide = {
  id: 'nets',
  version: 1,
  title: 'How to play Cricket Nets',
  steps: [
    { icon: <BaseballIcon size={20} color={C} weight="fill" />, text: 'An over is 6 balls. Tap Bowl it and look up for the 3-2-1.' },
    { icon: <HandTapIcon size={20} color={C} weight="fill" />, text: 'Tap the ball as it reaches your bat: early pulls it, late cuts it.' },
    { icon: <ShieldIcon size={20} color="#e0a92e" weight="fill" />, text: 'Wide of the stumps? Leave it: no tap, no harm.' },
    { icon: <LightningIcon size={20} color="#e05b5b" weight="fill" />, text: 'Runs score; a wicket takes 5 off. Your best over each day counts.' },
    { icon: <TargetIcon size={20} color="#3fa9f5" weight="bold" />, text: 'Bowling day: pick a ball, tap where it should bounce, let it go.' },
    { icon: <CrosshairIcon size={20} color="#7b6ee0" weight="bold" />, text: 'One over a day is free; Move points open more.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'The last day is the super over: it counts double.' },
  ],
};
