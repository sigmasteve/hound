import React from 'react';
import { CameraIcon, CrosshairIcon, FootprintsIcon, LightningIcon, MapTrifoldIcon, TrophyIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// The Most steps race in 3D (0469's chase). Bump `version` when it changes.
export const RACE_HOW_TO: HowToGuide = {
  id: 'race3d',
  version: 1,
  title: 'How the race works',
  steps: [
    { icon: <FootprintsIcon size={20} color="#ff8a3d" weight="fill" />, text: 'Every Move point moves your hound along the trail.' },
    { icon: <MapTrifoldIcon size={20} color="#7b6ee0" weight="fill" />, text: 'The markers are real totals. The leader sets the pace.' },
    { icon: <CameraIcon size={20} color="#4f7be0" weight="fill" />, text: 'Tap Leader or Whole field to look. It comes back to you.' },
    { icon: <CrosshairIcon size={20} color="#e5484d" weight="bold" />, text: 'Each day you chase someone ahead. Win the day to catch them.' },
    { icon: <LightningIcon size={20} color="#e0a92e" weight="fill" />, text: 'Pick tomorrow’s chase, or Hound picks whoever’s just ahead.' },
    { icon: <TrophyIcon size={20} color="#f5c542" weight="fill" />, text: 'Passing them on the board still takes more in total.' },
  ],
};
