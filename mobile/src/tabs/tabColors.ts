// Each tab in the colour of what it's for (Steve, Dec 2026: "Each tab is
// coloured by its category"): Move green, Fast orange, Games purple,
// Together blue, Hound gold; Today in Hound's own lavender. Move, Games and
// Hound are the colours Today's sections use (home/sections.tsx).
export type TabKind = 'move' | 'fast' | 'games' | 'together' | 'hound';

const DARK: Record<TabKind, string> = { move: '#62d39b', fast: '#ff9a4d', games: '#a991ff', together: '#5aa9ff', hound: '#f0b25a' };
const LIGHT: Record<TabKind, string> = { move: '#1f8a57', fast: '#c95f12', games: '#6b5bd6', together: '#2a73c9', hound: '#a8741c' };

export function tabColor(kind: TabKind, mode: string): string {
  return (mode === 'light' ? LIGHT : DARK)[kind];
}
