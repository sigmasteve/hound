import React from 'react';
import { CoinsIcon, DiceFiveIcon, HandSwipeRightIcon, LightningIcon, LockOpenIcon, StackIcon, UsersThreeIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Hound Craps' "How to play" (0336's card). Bump `version` when the game
// changes.
const C = '#2f9e62';
export const CRAPS_HOW_TO: HowToGuide = {
  id: 'craps',
  version: 2,
  title: 'How to play Hound Craps',
  steps: [
    { icon: <CoinsIcon size={20} color="#e0a92e" weight="fill" />, text: 'Tap a chip, then a spot on the felt: start on the Pass Line.' },
    { icon: <HandSwipeRightIcon size={20} color="#7b6ee0" weight="fill" />, text: 'Flick the dice up the table, or tap Roll.' },
    { icon: <DiceFiveIcon size={20} color={C} weight="fill" />, text: 'Come-out: 7 or 11 wins, 2, 3, 12 loses. Else it’s the point.' },
    { icon: <StackIcon size={20} color={C} weight="fill" />, text: 'Roll the point again before a 7 to win. Back it with Odds.' },
    { icon: <LightningIcon size={20} color="#e05b5b" weight="fill" />, text: 'Move points add chips and perks. Most chips won wins.' },
    { icon: <LockOpenIcon size={20} color="#7b6ee0" weight="fill" />, text: 'Each new Craps game you join opens more of the table.' },
    { icon: <UsersThreeIcon size={20} color="#e0a92e" weight="fill" />, text: 'With friends, one shoots: ride with them (Pass) or bet against.' },
  ],
};
