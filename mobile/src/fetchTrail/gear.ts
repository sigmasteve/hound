// Fetch Trail's gear (0325): what today's Move points put in the bag. No
// three.js here, so the screen can import it without the 3D modules.

export type GearKey = 'board' | 'rocket' | 'jump' | 'magnet';

export const GEAR: { key: GearKey; name: string; earn: (per: number, any?: number) => string }[] = [
  { key: 'board', name: 'Hoverboard', earn: (per) => `1 per ${per.toLocaleString()} Move points` },
  { key: 'rocket', name: 'Rocket', earn: (per) => `1 per ${per.toLocaleString()} Move points` },
  { key: 'jump', name: 'Spring paws', earn: (per, any) => `1 per ${per.toLocaleString()} strength${any ? ` or ${any.toLocaleString()} Move` : ''} points` },
  { key: 'magnet', name: 'Treat magnet', earn: (per, any) => `1 per ${per.toLocaleString()} cardio${any ? ` or ${any.toLocaleString()} Move` : ''} points` },
];

export const GEAR_SAYS: Record<GearKey, string> = {
  board: 'Hoverboard! It takes your next crash',
  rocket: 'Rocket! Grab the sky treats',
  jump: 'Spring paws: 2 big jumps in 10 s!',
  magnet: 'Treat magnet!',
};
