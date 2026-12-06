// Fetch Trail's power-ups (0338; Steve, Dec 2026: "can we add some
// power-ups to the trail"): found on the trail itself, free, about one every
// 250-350 m, a glowing token with a beam of light over it. Unlike the gear
// (today's Move points), they're luck and timing. No three.js here, so the
// screen can import it without the 3D modules.

export type PowerKind = 'double' | 'slow' | 'shield';

export const POWERS: { key: PowerKind; name: string; secs: number; color: string; says: string }[] = [
  { key: 'double', name: '2× Treats', secs: 8, color: '#ffd24a', says: '2× Treats! Every treat counts twice' },
  { key: 'slow', name: 'Slow-mo', secs: 6, color: '#6cc6ff', says: 'Slow-mo! Easier to dodge' },
  { key: 'shield', name: 'Shield', secs: 10, color: '#5ee0c1', says: 'Shield! One crash is free' },
];

export const POWER_SECONDS: Record<PowerKind, number> = { double: 8, slow: 6, shield: 10 };

export type PowersUsed = { double: number; slow: number; shield: number; saved: number };
export const noPowers = (): PowersUsed => ({ double: 0, slow: 0, shield: 0, saved: 0 });
