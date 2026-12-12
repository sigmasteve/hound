// An estimate of the active calories a walk, run, hike or ride recorded in
// Hound burned, saved with it to Apple Health (Steve, Dec 2026: Hound's runs
// showed 0 calories in Fitness). Pure.
//
// Walks, hikes and runs use the ACSM equations from the pace and the climb
// (oxygen cost in ml/kg/min, the resting 3.5 left out, since Health's active
// calories don't count it; 5 kcal a litre). A ride uses its average speed's
// MET, less the resting one. Your weight comes from Health; without it, 75 kg.
// It's an estimate: a watch that measured the same time keeps its own, and
// Health's daily totals favour the watch's.

export type CalKind = 'walk' | 'run' | 'hike' | 'ride' | 'strength';

export const DEFAULT_KG = 75;
const RUN_FROM_M_MIN = 134; // past 8 km/h a "walk" is a jog

export function activeKcal(x: { kind: CalKind; movingMin: number; distanceM: number; climbM?: number; weightKg?: number | null }): number {
  const min = Math.max(0, x.movingMin);
  if (min < 1) return 0;
  const kg = x.weightKg && x.weightKg >= 30 && x.weightKg <= 250 ? x.weightKg : DEFAULT_KG;
  const dist = Math.max(0, x.distanceM);
  if (x.kind === 'ride') {
    const mph = dist / 1609.344 / (min / 60);
    const met = mph < 10 ? 4 : mph < 12 ? 6 : mph < 14 ? 8 : mph < 16 ? 10 : 12;
    return Math.round((met - 1) * kg * (min / 60));
  }
  if (x.kind === 'strength') return Math.round(2.5 * kg * (min / 60));
  const speed = dist / min; // m/min
  const grade = dist > 0 ? Math.min(0.15, Math.max(0, (x.climbM ?? 0) / dist)) : 0;
  const running = x.kind === 'run' || speed > RUN_FROM_M_MIN;
  const net = running ? 0.2 * speed + 0.9 * speed * grade : 0.1 * speed + 1.8 * speed * grade;
  return Math.round(((net * kg) / 1000) * 5 * min);
}
