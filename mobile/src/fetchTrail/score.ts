// Fetch Trail's score (0326; Steve, Dec 2026: meters, treats and how far
// you lasted). The trail speeds up the further you go, so each meter is
// worth more: ×1 at the start, rising evenly to ×3 at 2 km, ×3 after.
// Plus 5 a treat (a stick is 5 treats). The server's `fetch_score` is the
// same: change the two together.

export const TREAT_POINTS = 5;

export function fetchScore(meters: number, treats: number): number {
  const m = Math.max(0, Math.floor(meters || 0));
  const t = Math.max(0, Math.floor(treats || 0));
  const dist = m <= 2000 ? m + (m * m) / 2000 : 4000 + 3 * (m - 2000);
  return Math.round(dist + TREAT_POINTS * t);
}

// The meters' worth right now: ×1.0 to ×3.0.
export function meterMultiplier(meters: number): number {
  return Math.min(3, 1 + Math.max(0, meters) / 1000);
}
