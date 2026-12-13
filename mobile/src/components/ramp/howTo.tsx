import React from 'react';
import { ArrowBendUpLeftIcon, CalendarCheckIcon, CoinsIcon, FireIcon, HandSwipeRightIcon, TargetIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../HowToPlay';

// Ramp Roll's "How to play" (0336's card), shown over the lane while ready
// to roll. Bump `version` when the game changes.
const C = '#7b6ee0';
export const RAMP_HOW_TO: HowToGuide = {
  id: 'ramproll',
  version: 2,
  title: 'How to play Ramp Roll',
  steps: [
    { icon: <HandSwipeRightIcon size={20} color={C} weight="fill" />, text: 'Flick the ball up the lane. The marker shows where it will land.' },
    { icon: <TargetIcon size={20} color="#e25d8f" weight="fill" />, text: 'Swipe harder and it climbs; angle it to slide. Let go on your ring.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'The corner pockets are worth 100. Off a side wall, it bounces in.' },
    { icon: <CalendarCheckIcon size={20} color={C} weight="fill" />, text: '9 balls a game. 1 game a day, +1 per 1,500 Move points, up to 3.' },
    { icon: <FireIcon size={20} color="#ff7a2f" weight="fill" />, text: 'Cardio Move points earn a hot ball (×2); strength a big ball.' },
    { icon: <ArrowBendUpLeftIcon size={20} color={C} weight="bold" />, text: 'Too soft and it rolls back: 0. Your best game each day counts.' },
    { icon: <CoinsIcon size={20} color="#e0a92e" weight="fill" />, text: 'In a Global, every ball pays Paw Coins for the Prize Counter.' },
  ],
};
