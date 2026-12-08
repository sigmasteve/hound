import React from 'react';
import { ArrowsOutLineHorizontalIcon, CalendarCheckIcon, HandTapIcon, HeartbeatIcon, RocketLaunchIcon, StorefrontIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Hound Pinball's "How to play" (0336's card). Bump `version` when the game changes.
const C = '#7b6ee0';
export const PINBALL_HOW_TO: HowToGuide = {
  id: 'pinball',
  version: 3,
  title: 'How to play Hound Pinball',
  steps: [
    { icon: <RocketLaunchIcon size={20} color={C} weight="fill" />, text: 'Hold Launch to pull the plunger back, let go to fire.' },
    { icon: <HandTapIcon size={20} color={C} weight="fill" />, text: 'Touch the left or right half to flip. Both at once works.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'Spell H-O-U-N-D up top for multiball. 3 ramps light the Jackpot.' },
    { icon: <ArrowsOutLineHorizontalIcon size={20} color={C} weight="bold" />, text: 'Nudge to save a ball: strength Move points give you nudges.' },
    { icon: <HeartbeatIcon size={20} color="#e5484d" weight="fill" />, text: 'Every 20,000 points, and time up top, raise your hound as a stopper.' },
    { icon: <CalendarCheckIcon size={20} color={C} weight="fill" />, text: '3 balls a day are free; Move points add more, up to 7.' },
    { icon: <StorefrontIcon size={20} color={C} weight="fill" />, text: 'Tables: new looks for Bones. Same table, so it’s fair.' },
  ],
};
