import type { MainTab, MainTabParam, MoveSide, TogetherPart } from '../navigation/types';

// Where a tab name lands (types.ts): the tab, and the side of it to show.
// The old names still work, so a push or a link from an older build, and
// every popTo('Main', { tab: 'challenges' }), opens the right place.
export interface TabTarget {
  tab: MainTab;
  move?: MoveSide;
  together?: TogetherPart;
}

export function tabTarget(t: MainTabParam): TabTarget {
  switch (t) {
    case 'challenges':
      return { tab: 'games' };
    case 'you':
      return { tab: 'hound' };
    case 'fast':
    case 'fasting':
      return { tab: 'move', move: 'fast' };
    case 'friends':
    case 'clubs':
    case 'community':
    case 'pack':
      return { tab: 'together', together: t };
    case 'move':
      return { tab: 'move' };
    default:
      return { tab: t };
  }
}

// Time in Hound (0310) names each area; the tabs with sides name the side,
// so Admin's card shows Move and Fast, and Together's four, apart.
export function tabArea(tab: MainTab, move: MoveSide, together: TogetherPart): string {
  switch (tab) {
    case 'home':
      return 'Today';
    case 'move':
      return move === 'fast' ? 'Fast' : 'Move';
    case 'games':
      return 'Games';
    case 'together':
      return `Together · ${together === 'pack' ? 'Pack' : together[0].toUpperCase() + together.slice(1)}`;
    case 'hound':
      return 'Hound';
  }
}
