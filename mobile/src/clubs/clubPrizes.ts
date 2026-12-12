// Whether a game's prizes pay anything: a club game (0386/0387) is a friends'
// game with no Bones prizes, so its card leaves "prizes in Bones" out.
export function clubPrizes(p: { places?: number[] | null; top10?: number | null } | null | undefined): boolean {
  if (!p) return false;
  return (p.places ?? []).some((n) => Number(n) > 0) || Number(p.top10 ?? 0) > 0;
}
