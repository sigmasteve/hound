import type { BoardRow } from './moveBoardApi';

// How Today says your place on the Move board (Steve, Dec 2026: "redo the
// move board so it doesn't show the number of users if it's less than 50.
// Maybe just the place"; he picked "Place + gap to next"). Under
// BOARD_COUNT_FROM people the board shows only your place, with the Move
// points to the next place under it (in 1st, your lead), so a small day reads
// "2nd" and a reason to walk, not "2/10". From BOARD_COUNT_FROM the count
// comes back ("2nd of 64"). Pure: the yard (3D and 2D) and Classic's card
// all read it, so they agree.

export const BOARD_COUNT_FROM = 50;

export interface BoardToday {
  place: number;
  people: number;
  total: number;
  rows: BoardRow[];
}

export interface BoardPlace {
  // "2nd"
  place: string;
  // "2nd of 64" from BOARD_COUNT_FROM, else the place alone.
  placeOf: string;
  // "of 64", or null under BOARD_COUNT_FROM.
  count: string | null;
  // The gap: "341 to 1st", "Up by 120", "Tied for 1st" ("Tied" on the LED board), "Leading";
  // null when there's nothing to say.
  line: string | null;
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

// A number short enough for an LED sign: 340, 1.2k, 12k.
export function shortPts(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10000) return `${(Math.floor(n / 100) / 10).toString()}k`;
  return `${Math.floor(n / 1000)}k`;
}

export function boardPlace(t: BoardToday | null | undefined, opts: { short?: boolean } = {}): BoardPlace | null {
  if (!t || !t.place) return null;
  const num = (n: number) => (opts.short ? shortPts(n) : n.toLocaleString());
  const place = ordinal(t.place);
  const count = t.people >= BOARD_COUNT_FROM ? `of ${opts.short ? t.people : t.people.toLocaleString()}` : null;
  // The rows are the board's order with you first among a tie: the row just
  // above you is the next place up, the one just below the next one down.
  const i = t.rows.findIndex((r) => r.me);
  const above = i > 0 ? t.rows[i - 1] : null;
  const below = i >= 0 && i + 1 < t.rows.length ? t.rows[i + 1] : null;
  let line: string | null = null;
  if (above && above.total > t.total) line = `${num(above.total - t.total + 1)} to ${ordinal(above.place)}`;
  else if (t.place === 1 && below && below.total === t.total) line = opts.short ? 'Tied' : 'Tied for 1st';
  else if (t.place === 1 && below) line = `Up by ${num(t.total - below.total)}`;
  else if (t.place === 1) line = 'Leading';
  return { place, placeOf: count ? `${place} ${count}` : place, count, line };
}
