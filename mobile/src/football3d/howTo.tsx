import React from 'react';
import { ArrowFatUpIcon, CrosshairIcon, FootballIcon, GiftIcon, HandTapIcon, LightningIcon, TargetIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Punt, Pass & Kick in 3D's "How to play" (0336's card, PK5 on the design
// canvas). Bump `version` when the game changes. The flick is the 3-Point
// Contest's and the ring Hound Dunk's ("Similar games play the same").
const C = '#f08a24';
export const PPK_HOW_TO: HowToGuide = {
  id: 'ppk3d',
  version: 1,
  title: 'How to play Punt, Pass & Kick',
  steps: [
    { icon: <HandTapIcon size={20} color={C} weight="fill" />, text: 'Tap Snap. A ring closes on the ball: swipe up as it goes green.' },
    { icon: <ArrowFatUpIcon size={20} color="#7b6ee0" weight="fill" />, text: 'Flick harder for a longer kick. Straight up flies straight.' },
    { icon: <LightningIcon size={20} color="#7b6ee0" weight="fill" />, text: 'Early pulls it left, late pushes it right.' },
    { icon: <CrosshairIcon size={20} color="#2f9e5a" weight="fill" />, text: 'Pass: swipe toward the receiver whose ring is green.' },
    { icon: <FootballIcon size={20} color={C} weight="fill" />, text: 'Punt: a firm flick. Pick backspin to stop it inside the 10.' },
    { icon: <GiftIcon size={20} color="#e0a92e" weight="fill" />, text: 'A golden ball or a punt in the sponsor’s box scores double.' },
    { icon: <TargetIcon size={20} color="#e05b5b" weight="fill" />, text: 'Your best try in each event each day counts. Meter is in the corner.' },
  ],
};
