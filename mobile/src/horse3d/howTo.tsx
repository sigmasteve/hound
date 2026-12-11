import React from 'react';
import { BasketballIcon, CrosshairIcon, HandTapIcon, LinkIcon, PersonSimpleIcon, StarIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// H-O-R-S-E in 3D's "How to play" (0336's card), over the court while you
// aim, as the Shootout, Golf and the Derby have in 3D. Bump `version` when
// the game changes.
const C = '#f08a24';
export const HORSE_HOW_TO: HowToGuide = {
  id: 'horse',
  version: 1,
  title: 'How to play H-O-R-S-E',
  steps: [
    { icon: <HandTapIcon size={20} color={C} weight="fill" />, text: 'Your turn to set: tap the floor where you’ll shoot from.' },
    { icon: <LinkIcon size={20} color="#7b6ee0" weight="bold" />, text: 'Chain calls: off the floor, the scoreboard, the glass, and more.' },
    { icon: <CrosshairIcon size={20} color="#2f9e5b" weight="bold" />, text: 'Shoot, then Release! in the green. Every call narrows it.' },
    { icon: <BasketballIcon size={20} color={C} weight="fill" />, text: 'Make it and they must match it: same spot, same calls.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'Miss a match and take a letter. Spell the word and you’re out.' },
    { icon: <StarIcon size={20} color="#e0a92e" weight="fill" />, text: 'A big day unlocks the stands, the rafters, the lot and the roof.' },
    { icon: <PersonSimpleIcon size={20} color="#7b6ee0" weight="bold" />, text: 'Who shoots: your hound, a man or a woman (the ▾ pill).' },
  ],
};
