import React from 'react';
import { BaseballIcon, CameraIcon, CrosshairIcon, FireIcon, HandTapIcon, PersonSimpleIcon, StarIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// The Home Run Derby in 3D's "How to play" (0336's card), over the ballpark
// while ready, as the Shootout and Golf have in 3D. Bump `version` when the
// game changes.
const C = '#e0a92e';
export const DERBY_HOW_TO: HowToGuide = {
  id: 'derby',
  version: 1,
  title: 'How to play the Home Run Derby',
  steps: [
    { icon: <BaseballIcon size={20} color={C} weight="fill" />, text: 'Tap Pitch. Every pitch is a meatball: be right on time.' },
    { icon: <CrosshairIcon size={20} color="#2f9e5b" weight="bold" />, text: 'Meter: tap Swing! as the marker crosses the middle.' },
    { icon: <HandTapIcon size={20} color="#3fa9f5" weight="fill" />, text: 'Tap ball: look up for the 3-2-1, then tap the ball in the box.' },
    { icon: <CameraIcon size={20} color="#7b6ee0" weight="fill" />, text: 'The camera follows a homer out. Plate and Side switch it.' },
    { icon: <FireIcon size={20} color="#e05b5b" weight="fill" />, text: '450 ft sets off fireworks; 475 ft is a Moonshot, worth 2.' },
    { icon: <StarIcon size={20} color={C} weight="fill" />, text: 'A golden ball counts double. Hit the sign on the wall for Bones.' },
    { icon: <PersonSimpleIcon size={20} color="#7b6ee0" weight="bold" />, text: 'Who bats: your hound, a man or a woman (the ▾ pill).' },
  ],
};
