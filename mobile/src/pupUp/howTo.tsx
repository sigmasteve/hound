import React from 'react';
import { ArrowsOutCardinalIcon, BoneIcon, CalendarCheckIcon, LightningIcon, StackPlusIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';
import { TileIcon } from './TileArt';
import { SQUIRREL } from './rules';

// Pup Up's "How to play" (0336's card). Bump `version` when the game changes,
// so everyone sees it once more.
const C = '#8371d1';
export const PUP_HOW_TO: HowToGuide = {
  id: 'pup_up',
  version: 1,
  title: 'How to play Pup Up',
  steps: [
    { icon: <ArrowsOutCardinalIcon size={20} color={C} weight="bold" />, text: 'Swipe any way: every tile slides as far as it can.' },
    { icon: <StackPlusIcon size={20} color={C} weight="fill" />, text: 'Two the same make the next one up: Kibble to Golden Bone.' },
    { icon: <TileIcon level={SQUIRREL} size={22} />, text: 'A squirrel blocks a square. Merge beside it to chase it off.' },
    { icon: <LightningIcon size={20} color="#2fa36b" weight="fill" />, text: 'Move points fill your bag: Rewind, Fetch a tile, Swap two.' },
    { icon: <CalendarCheckIcon size={20} color="#f08a24" weight="fill" />, text: 'One counted try a day, more from Move points. Best one counts.' },
    { icon: <BoneIcon size={20} color="#e0a92e" weight="fill" />, text: 'No moves left ends the try. Free play never counts.' },
    { icon: <TrophyIcon size={20} color="#e0a92e" weight="fill" />, text: 'Everyone gets the same drops today: beat your friends.' },
  ],
};
