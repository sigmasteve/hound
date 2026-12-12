import React from 'react';
import { ArrowCounterClockwiseIcon, CrownIcon, CubeIcon, FootprintsIcon, HandTapIcon, TimerIcon } from 'phosphor-react-native';
import type { HowToGuide } from '../components/HowToPlay';

// Hound Chess's "How to play" (0336's card), over the board in a game, 2D
// and 3D alike. Bump `version` when the game changes.
const C = '#7b6ee0';
export const CHESS_HOW_TO: HowToGuide = {
  id: 'chess',
  version: 1,
  title: 'How to play Hound Chess',
  steps: [
    { icon: <HandTapIcon size={20} color={C} weight="fill" />, text: 'Tap one of your pieces, then a dot to move it there.' },
    { icon: <CrownIcon size={20} color="#e0a92e" weight="fill" />, text: 'A blue ring is a piece you can take. Checkmate wins.' },
    { icon: <FootprintsIcon size={20} color="#46b37a" weight="fill" />, text: 'Pawns and king are always free. Move points free the rest.' },
    { icon: <TimerIcon size={20} color="#f08a24" weight="fill" />, text: 'The clock shows each side’s time. Yours runs on your turn.' },
    { icon: <ArrowCounterClockwiseIcon size={20} color={C} weight="bold" />, text: 'Changed your mind? Undo takes a move back for 5 seconds.' },
    { icon: <CubeIcon size={20} color={C} weight="fill" />, text: '3D turns the board solid. Pick Hound or Marble pieces.' },
  ],
};
