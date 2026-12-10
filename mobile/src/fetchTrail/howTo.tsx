import React from 'react';
import { ArrowFatUpIcon, ArrowsLeftRightIcon, BoneIcon, DoorIcon, GhostIcon, RocketIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Fetch Trail's "How to play" (0336). Bump `version` when the game changes,
// so everyone sees it once more.
const C = '#7b6ee0';
export const FETCH_HOW_TO: HowToGuide = {
  id: 'fetch_trail',
  version: 4,
  title: 'How to play Fetch Trail',
  steps: [
    { icon: <ArrowsLeftRightIcon size={20} color={C} weight="bold" />, text: 'Swipe left or right to change lanes, or turn on Tilt and lean the phone.' },
    { icon: <ArrowFatUpIcon size={20} color={C} weight="fill" />, text: 'Swipe up or tap to jump logs (tap again to double jump). Go round bushes.' },
    { icon: <BoneIcon size={20} color="#e0a92e" weight="fill" />, text: 'Grab treats and power-ups. Each day your best run’s treats go in your jar for the shop.' },
    { icon: <DoorIcon size={20} color={C} weight="fill" />, text: 'Every 300 m, run through a dog door: +150 m, a treat room or a squirrel chase.' },
    { icon: <RocketIcon size={20} color="#e5484d" weight="fill" />, text: 'Today’s Move points fill your gear bag. Tap a gear button on the trail to use it.' },
    { icon: <GhostIcon size={20} color="#8f7bff" weight="fill" />, text: 'Ghost: race a friend’s run, or your best, on the very same trail.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'Score: your meters (worth up to ×3 the further you go) plus treats. Crashed? A Golden Bone keeps you going.' },
  ],
};
