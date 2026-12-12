import React from 'react';
import { ArrowFatUpIcon, BasketballIcon, CarProfileIcon, ExamIcon, HandSwipeRightIcon, LightningIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Hound Dunk's "How to play" (0336's card). Bump `version` when the game
// changes.
const C = '#f08a24';
export const DUNK_HOW_TO: HowToGuide = {
  id: 'dunk',
  version: 2,
  title: 'How to play Hound Dunk',
  steps: [
    { icon: <BasketballIcon size={20} color={C} weight="fill" />, text: 'Pick a dunk and tap Go. Your dunker runs at the rim.' },
    { icon: <ArrowFatUpIcon size={20} color="#7b6ee0" weight="fill" />, text: 'Swipe up as the ring closes and the floor spot turns green.' },
    { icon: <HandSwipeRightIcon size={20} color="#7b6ee0" weight="fill" />, text: 'In the air, swipe each arrow on its ring. The last one slams it.' },
    { icon: <ExamIcon size={20} color="#e0a92e" weight="fill" />, text: 'Five judges score it. Harder dunks score more when made.' },
    { icon: <LightningIcon size={20} color="#e05b5b" weight="fill" />, text: 'Move points open rounds, Big hops and Hang time.' },
    { icon: <CarProfileIcon size={20} color="#1f9e8f" weight="fill" />, text: 'A sponsor’s car under the rim? Jump it for a bonus.' },
    { icon: <TrophyIcon size={20} color={C} weight="fill" />, text: '3 dunks a round, best 2 count. Your best round a day adds up.' },
  ],
};
