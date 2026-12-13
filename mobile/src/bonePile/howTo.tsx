import React from 'react';
import { BoneIcon, HandTapIcon, LightningIcon, SparkleIcon, StackIcon, TimerIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Bone Pile's "How to play" (0336's card). Bump `version` when the game
// changes, so everyone sees it once more.
const C = '#7b6ee0';
export const BONE_HOW_TO: HowToGuide = {
  id: 'bone_pile',
  version: 3,
  title: 'How to play Bone Pile',
  steps: [
    { icon: <HandTapIcon size={20} color={C} weight="fill" />, text: 'Tap two free tiles that match: the same number and picture.' },
    { icon: <SparkleIcon size={20} color="#2a9d8f" weight="fill" />, text: 'Coloured frames: any season matches a season, any treat a treat.' },
    { icon: <StackIcon size={20} color={C} weight="fill" />, text: 'Free tiles: nothing on top, one side open. Your day: all 3 added.' },
    { icon: <TimerIcon size={20} color="#f08a24" weight="fill" />, text: 'Match fast for combos. Time left at the end adds to your score.' },
    { icon: <LightningIcon size={20} color="#2fa36b" weight="fill" />, text: 'Today’s Move points fill your bag: Sniff, Dig, Rewind, Fetch, Zoomies.' },
    { icon: <BoneIcon size={20} color="#e0a92e" weight="fill" />, text: 'Stuck? A Golden Bone shuffles and adds time, or ask your pack.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'Three piles a day, each harder, more kinds of tile. Friends race too.' },
  ],
};
