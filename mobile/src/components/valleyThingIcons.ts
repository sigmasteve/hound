// A picture for each thing the Valley counts (0512's valley_things groups and
// puzzle ids), for Admin's What gets played and Valley XP sections.
const ICONS: Record<string, string> = {
  bridge: '🌉',
  raft: '🛶',
  cart: '🛒',
  fish: '🐟',
  orchard: '🍎',
  flag: '🚩',
  'raid-lake': '🌙',
  digs: '⛏️',
  'friend-flag': '🤝',
  'friend-crates': '📦',
  boss: '⚡',
  errands: '📋',
  errand: '📋',
  tale: '📜',
  keepsake: '🎁',
  dig: '🪏',
  enemy: '👾',
  place: '🗺️',
  doghouse: '🏠',
  build: '🔨',
  puzzle: '🧩',
};

export function thingIcon(id: string): string {
  if (ICONS[id]) return ICONS[id];
  const base = id.replace(/-(\d|none|try)$/, '');
  return ICONS[base] ?? '🧩';
}
