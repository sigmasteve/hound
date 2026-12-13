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

// Where a roll lands before the server's wobble (Dec 2026, the live landing
// marker; Steve: "the game mechanics doesn't match my angle"): ramp_land
// (0345) with its two random nudges at 0, so the marker sits where the ball
// is aimed and the nudges (up to NOISE across and up) are the circle round
// it. Change it with ramp_land.
export const NOISE = { u: 0.12, v: 0.08 };
export type AimOutcome = 'short' | 'pocket' | 'ring' | 'bounce' | 'over' | 'miss';
export function rampAim(angle: number, speed: number, big = false): { u: number; v: number; ring: number; outcome: AimOutcome; wall: number } {
  const f = big ? 1.1 : 1;
  const fp = big ? 1.2 : 1;
  let u = (angle / 100) * 1.05;
  let v = 0.08 + (speed / 100) * 0.95;
  if (speed < 22) return { u, v: 0, ring: 0, outcome: 'short', wall: 0 };
  let wall = 0;
  if (Math.abs(u) > 0.88) {
    wall = Math.sign(u);
    u = wall * Math.max(0, 1.76 - Math.abs(u));
  }
  let outcome: AimOutcome | null = null;
  if (v > 1) {
    outcome = 'over';
    v = 0.75;
  }
  if (outcome == null) {
    for (const p of POCKETS) {
      if (((u - p.u) / (0.107 * fp)) ** 2 + ((v - p.v) / (0.065 * fp)) ** 2 <= 1) return { u, v, ring: 100, outcome: 'pocket', wall };
    }
  }
  let ring = 0;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < RINGS.length; i++) {
      const r = RINGS[i];
      if ((u / (r.ru * f)) ** 2 + ((v - r.v) / (r.rv * f)) ** 2 <= 1) {
        ring = RING_VALUES[i];
        break;
      }
    }
    if (ring > 0 || Math.abs(u) > 1 || v < 0.5) break;
    v -= 0.25;
    outcome = outcome ?? 'bounce';
  }
  return { u, v, ring, outcome: ring === 0 ? 'miss' : (outcome ?? 'ring'), wall };
}

// What the marker says.
export function aimLabel(a: { ring: number; outcome: AimOutcome }, hot: boolean): string {
  if (a.outcome === 'short') return 'Too soft';
  if (a.ring === 0) return 'Off the rings';
  return `${a.ring}${hot ? ' × 2' : ''}`;
}
