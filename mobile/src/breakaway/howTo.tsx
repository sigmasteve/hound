import React from 'react';
import { ArrowFatUpIcon, ArrowsLeftRightIcon, CircleDashedIcon, DropIcon, PersonSimpleRunIcon, ShieldIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Breakaway's "How to play" (0336's card). Bump `version` when the game
// changes (and when breakawayRun.ts's rules do).
const C = '#7b6ee0';
export const BREAKAWAY_HOW_TO: HowToGuide = {
  id: 'breakaway',
  version: 1,
  title: 'How to play Breakaway',
  steps: [
    { icon: <PersonSimpleRunIcon size={20} color={C} weight="fill" />, text: 'Tap Go! and run the kickoff back 70 yards.' },
    { icon: <ArrowsLeftRightIcon size={20} color={C} weight="bold" />, text: 'Swipe or Juke to change lanes. Tacklers slide toward you, so juke late.' },
    { icon: <CircleDashedIcon size={20} color="#e0a92e" weight="bold" />, text: 'Spin beats anyone in the next 2 yards. Stiff-arms are automatic.' },
    { icon: <ArrowFatUpIcon size={20} color="#3fa9f5" weight="fill" />, text: 'Blue-ringed tacklers dive low: swipe up or Hurdle.' },
    { icon: <ShieldIcon size={20} color="#e0b04a" weight="fill" />, text: 'Run behind a gold blocker: he takes the next tackler in his lane.' },
    { icon: <DropIcon size={20} color="#3fa9f5" weight="fill" />, text: 'Juice is how far you can run: bottles +8, each tackler beaten +4.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'Yards score, +20 for a TD. Your best run each day counts.' },
  ],
};
