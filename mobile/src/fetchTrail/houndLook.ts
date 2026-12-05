import { KENNEL_ITEMS, breedCoatColors, breedForItem } from '../kennel/kennelItems';
import type { Kennel } from '../kennel/kennelApi';
import type { HoundLook } from './trailLooks';

// Your hound for the trail: the coat, ears and neck item the Kennel has.
export function houndLookOf(k: Kennel | null): HoundLook {
  const c = breedCoatColors(breedForItem(k?.breedId), k?.coatId);
  const neck = k?.neckId ? KENNEL_ITEMS.find((i) => i.id === k.neckId) : undefined;
  return {
    coat: c.coat,
    dark: c.dark,
    light: c.light,
    ears: (k?.ears as HoundLook['ears']) ?? 'floppy',
    neck: neck?.color ?? null,
    neckKind: neck?.kind === 'bandana' ? 'bandana' : neck ? 'collar' : null,
  };
}
