import { KENNEL_ITEMS, breedForItem, type HoundBreed } from '../kennel/kennelItems';
import type { Kennel } from '../kennel/kennelApi';

// What your hound wears in the Kennel, for the yard's 3D hound (Steve, Dec
// 2026: "I need the Kennel view of the Hound to also appear on Today's new
// view. That will give users a bigger reason to switch"). Only the kind and
// the colours: yard3d/houndDress.ts draws each kind, and an item with a kind
// it doesn't know yet gets its slot's stand-in in its colour, so a new
// Kennel item never shows up bare.

export interface Worn {
  kind: string;
  color: string;
  accent: string | null;
}

export interface HoundOutfit {
  breed: HoundBreed | null;
  head: Worn | null;
  face: Worn | null;
  body: Worn | null;
  feet: Worn | null;
  neck: Worn | null;
}

const worn = (id: string | null | undefined): Worn | null => {
  if (!id) return null;
  const it = KENNEL_ITEMS.find((i) => i.id === id);
  return it ? { kind: it.kind, color: it.color, accent: it.accent ?? null } : null;
};

export function outfitOf(k: Kennel | null): HoundOutfit {
  return {
    breed: breedForItem(k?.breedId),
    head: worn(k?.headId),
    face: worn(k?.faceId),
    body: worn(k?.bodyId),
    feet: worn(k?.feetId),
    neck: worn(k?.neckId),
  };
}

// A short key, so the world rebuilds the hound only when the outfit changes.
export function outfitKey(o: HoundOutfit | null | undefined): string {
  if (!o) return '';
  const w = (x: Worn | null) => (x ? `${x.kind}:${x.color}:${x.accent ?? ''}` : '-');
  return [o.breed ?? '-', w(o.head), w(o.face), w(o.body), w(o.feet), w(o.neck)].join('|');
}
