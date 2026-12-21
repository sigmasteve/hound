import React from 'react';
import { BoneIcon, CalendarCheckIcon, LightningIcon, NewspaperIcon, TimerIcon, TrophyIcon, UsersThreeIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// The Daily Sniff's "How to play" (0336's card). Bump `version` when the game
// changes, so everyone sees it once more.
const C = '#c98a3a';
export const SNIFF_HOW_TO: HowToGuide = {
  id: 'daily_sniff',
  version: 1,
  title: 'How to read The Daily Sniff',
  steps: [
    { icon: <NewspaperIcon size={20} color={C} weight="fill" />, text: 'A new paper every day: 10 questions, the same for everyone.' },
    { icon: <TimerIcon size={20} color="#e5484d" weight="fill" />, text: 'Each one has a clock, shorter as you go. Faster answers score more.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'The tenth question counts double.' },
    { icon: <LightningIcon size={20} color="#2fa36b" weight="fill" />, text: 'Move points earn Sniff (takes away two) and Paws (+5 seconds).' },
    { icon: <CalendarCheckIcon size={20} color={C} weight="fill" />, text: 'One go a day. Read it every day to keep your streak.' },
    { icon: <BoneIcon size={20} color="#e0a92e" weight="fill" />, text: 'Bones for your first paper each day, more for a perfect 10.' },
    { icon: <UsersThreeIcon size={20} color="#3b6fd8" weight="fill" />, text: 'See how your friends answered once you’ve read it.' },
  ],
};
