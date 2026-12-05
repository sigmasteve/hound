// Fetch Trail's looks (0325): the colours behind each Trail shop item, for
// the trail (trailWorld.ts) and the shop's swatches. The items themselves
// (names, prices, who owns what) come from the server's fetch_items; this
// only says how each one looks. No three.js here, so screens can import it.

export interface BoardLook { deck: string; edge: string }
export interface RocketLook { body: string; nose: string; fire: string }
export interface TrailTheme { sky: string; ground: string; path: string; edge: string; prop: 'tree' | 'palm' | 'snowtree' | 'building' | 'pumpkin' }
export interface ExtraLook { color: string }

export const BOARDS: Record<string, BoardLook> = {
  board_classic: { deck: '#6a4fd3', edge: '#7fe8ff' },
  board_flame: { deck: '#e5484d', edge: '#ffb347' },
  board_galaxy: { deck: '#1d1b4f', edge: '#c08bff' },
  board_bone: { deck: '#fffaf0', edge: '#ffd24a' },
  board_golden: { deck: '#ffd24a', edge: '#fff2b0' },
};
export const ROCKETS: Record<string, RocketLook> = {
  rocket_classic: { body: '#e5484d', nose: '#f2f1f8', fire: '#ffb347' },
  rocket_firework: { body: '#4f9fe0', nose: '#ffd24a', fire: '#ff5ad1' },
  rocket_bone: { body: '#fffaf0', nose: '#c98a4a', fire: '#ffb347' },
  rocket_comet: { body: '#2b2a5a', nose: '#7fe8ff', fire: '#7fe8ff' },
};
export const TRAILS: Record<string, TrailTheme> = {
  trail_woodland: { sky: '#9fd3ff', ground: '#7fbf5a', path: '#c9a26b', edge: '#5d8f3e', prop: 'tree' },
  trail_beach: { sky: '#7fd8ff', ground: '#f2dca0', path: '#e8c98a', edge: '#d9b874', prop: 'palm' },
  trail_snow: { sky: '#d8ecff', ground: '#f7fbff', path: '#d9e4ef', edge: '#b9c9da', prop: 'snowtree' },
  trail_city: { sky: '#bcd2ee', ground: '#8fbf6a', path: '#9aa3ad', edge: '#7a828c', prop: 'building' },
  trail_halloween: { sky: '#3a2a5c', ground: '#4a3b2a', path: '#6a5338', edge: '#2f2418', prop: 'pumpkin' },
};
export const EXTRAS: Record<string, ExtraLook> = {
  extra_dust: { color: '#c9a26b' },
  extra_sparkle: { color: '#ffd24a' },
  extra_howl: { color: '#b9b0ef' },
  extra_squirrel: { color: '#a0522d' },
};

export const board = (id: string | null | undefined) => BOARDS[id ?? ''] ?? BOARDS.board_classic;
export const rocket = (id: string | null | undefined) => ROCKETS[id ?? ''] ?? ROCKETS.rocket_classic;
export const trail = (id: string | null | undefined) => TRAILS[id ?? ''] ?? TRAILS.trail_woodland;

// A shop swatch: the item's main colour and its ring.
export function swatch(id: string): { fill: string; ring: string } {
  if (BOARDS[id]) return { fill: BOARDS[id].deck, ring: BOARDS[id].edge };
  if (ROCKETS[id]) return { fill: ROCKETS[id].body, ring: ROCKETS[id].nose };
  if (TRAILS[id]) return { fill: TRAILS[id].ground, ring: TRAILS[id].sky };
  return { fill: EXTRAS[id]?.color ?? '#7b6ee0', ring: '#2e2b4a' };
}

// Your hound as the Kennel has it, for the trail.
export interface HoundLook {
  coat: string;
  dark: string;
  light: string;
  ears: 'floppy' | 'perky' | 'short';
  // The neck item's colour (a collar or bandana), or none.
  neck: string | null;
  neckKind: 'collar' | 'bandana' | null;
}

export interface TrailLooks {
  board: string;
  rocket: string;
  trail: string;
  extra: string | null;
}

export const GOLDEN_FALLBACK = [100, 150, 250, 375, 500];
