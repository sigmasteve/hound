// Ramp Roll's target, in the server's own numbers (ramp_land, 0314): u
// across (-1..1), v up it (0..1). The 2D lane (RampArt) and the 3D cabinet
// (rampWorld) both draw these, so change them with ramp_land.

export const RING_VALUES = [50, 40, 30, 20, 10];
// The rings, innermost first, as 0314's ramp_land has them.
export const RINGS: { v: number; ru: number; rv: number; color: string }[] = [
  { v: 0.6, ru: 0.165, rv: 0.059, color: '#e25d8f' },
  { v: 0.541, ru: 0.32, rv: 0.1, color: '#5cb8ff' },
  { v: 0.471, ru: 0.485, rv: 0.159, color: '#55c49a' },
  { v: 0.4, ru: 0.66, rv: 0.212, color: '#ff8a3d' },
  { v: 0.329, ru: 0.854, rv: 0.282, color: '#ffd24a' },
];
export const POCKETS = [
  { u: -0.806, v: 0.871 },
  { u: 0.806, v: 0.871 },
];
