// Hound Craps (0416/0417): the bets as the phone shows them. The server
// (0417_hound_craps.sql) decides every roll and pays every bet; this file only
// names them, says when they can go down, what they pay and how to explain a
// roll. The ids, levels and payouts are the server's: change them together.

export type BetId =
  | 'pass'
  | 'pass_odds'
  | 'field'
  | 'place_6'
  | 'place_8'
  | 'dontpass'
  | 'dont_odds'
  | 'come'
  | 'dontcome'
  | 'place_4'
  | 'place_5'
  | 'place_9'
  | 'place_10'
  | 'hard_4'
  | 'hard_6'
  | 'hard_8'
  | 'hard_10'
  | 'any7'
  | 'anycraps'
  | 'yo'
  | 'aces'
  | 'boxcars';

// When a bet can be put down: on a come-out roll (no point), once there's a
// point, or any roll.
export type BetWhen = 'comeout' | 'point' | 'any';

export interface BetInfo {
  id: BetId;
  name: string;
  level: 1 | 2 | 3 | 4 | 5;
  when: BetWhen;
  // What it pays, in words ("1 to 1", "7 to 6").
  pays: string;
  // One line on how it wins, for the bet sheet and training.
  how: string;
  // Rolls once and it's settled.
  oneRoll?: boolean;
  // Can be taken back down between rolls.
  takeDown?: boolean;
  // Needs a line bet under it (odds).
  needs?: 'pass' | 'dontpass';
}

export const BETS: BetInfo[] = [
  { id: 'pass', name: 'Pass Line', level: 1, when: 'comeout', pays: '1 to 1', how: '7 or 11 wins now, 2, 3 or 12 loses. Any other number is the point: roll it again before a 7.' },
  { id: 'pass_odds', name: 'Odds', level: 1, when: 'point', pays: '4/10 2:1 · 5/9 3:2 · 6/8 6:5', how: 'Backs your Pass Line once there’s a point, at true odds: the best bet on the table.', takeDown: true, needs: 'pass' },
  { id: 'field', name: 'Field', level: 2, when: 'any', pays: '1 to 1 · 2 pays 2:1 · 12 pays 3:1', how: 'One roll: 2, 3, 4, 9, 10, 11 or 12 wins. 5, 6, 7 or 8 loses.', oneRoll: true },
  { id: 'place_6', name: 'Place 6', level: 1, when: 'point', pays: '7 to 6', how: 'A 6 before a 7 wins, and it stays up for the next one.', takeDown: true },
  { id: 'place_8', name: 'Place 8', level: 1, when: 'point', pays: '7 to 6', how: 'An 8 before a 7 wins, and it stays up for the next one.', takeDown: true },
  { id: 'dontpass', name: 'Don’t Pass', level: 3, when: 'comeout', pays: '1 to 1', how: 'Against the shooter: 2 or 3 wins now, 12 pushes, 7 or 11 loses. Then a 7 before the point wins.' },
  { id: 'dont_odds', name: 'Don’t Odds', level: 3, when: 'point', pays: '4/10 1:2 · 5/9 2:3 · 6/8 5:6', how: 'Backs your Don’t Pass: a 7 before the point wins.', takeDown: true, needs: 'dontpass' },
  { id: 'come', name: 'Come', level: 2, when: 'point', pays: '1 to 1', how: 'Like a Pass Line bet started mid-game: 7 or 11 wins, 2, 3 or 12 loses, else it moves to that number.' },
  { id: 'dontcome', name: 'Don’t Come', level: 3, when: 'point', pays: '1 to 1', how: 'Like Don’t Pass mid-game: 2 or 3 wins, 12 pushes, 7 or 11 loses, else it moves to that number.' },
  { id: 'place_4', name: 'Place 4', level: 4, when: 'point', pays: '9 to 5', how: 'A 4 before a 7 wins, and it stays up.', takeDown: true },
  { id: 'place_5', name: 'Place 5', level: 4, when: 'point', pays: '7 to 5', how: 'A 5 before a 7 wins, and it stays up.', takeDown: true },
  { id: 'place_9', name: 'Place 9', level: 4, when: 'point', pays: '7 to 5', how: 'A 9 before a 7 wins, and it stays up.', takeDown: true },
  { id: 'place_10', name: 'Place 10', level: 4, when: 'point', pays: '9 to 5', how: 'A 10 before a 7 wins, and it stays up.', takeDown: true },
  { id: 'hard_4', name: 'Hard 4', level: 4, when: 'point', pays: '7 to 1', how: '2 and 2 before a 4 any other way, or a 7.', takeDown: true },
  { id: 'hard_6', name: 'Hard 6', level: 4, when: 'point', pays: '9 to 1', how: '3 and 3 before a 6 any other way, or a 7.', takeDown: true },
  { id: 'hard_8', name: 'Hard 8', level: 4, when: 'point', pays: '9 to 1', how: '4 and 4 before an 8 any other way, or a 7.', takeDown: true },
  { id: 'hard_10', name: 'Hard 10', level: 4, when: 'point', pays: '7 to 1', how: '5 and 5 before a 10 any other way, or a 7.', takeDown: true },
  { id: 'any7', name: 'Any 7', level: 5, when: 'any', pays: '4 to 1', how: 'One roll: a 7 wins.', oneRoll: true },
  { id: 'anycraps', name: 'Any Craps', level: 5, when: 'any', pays: '7 to 1', how: 'One roll: 2, 3 or 12 wins.', oneRoll: true },
  { id: 'yo', name: 'Yo (11)', level: 5, when: 'any', pays: '15 to 1', how: 'One roll: an 11 wins.', oneRoll: true },
  { id: 'aces', name: 'Aces (2)', level: 5, when: 'any', pays: '30 to 1', how: 'One roll: 1 and 1 wins.', oneRoll: true },
  { id: 'boxcars', name: 'Boxcars (12)', level: 5, when: 'any', pays: '30 to 1', how: 'One roll: 6 and 6 wins.', oneRoll: true },
];

export const BET_BY_ID: Record<BetId, BetInfo> = Object.fromEntries(BETS.map((b) => [b.id, b])) as Record<BetId, BetInfo>;

export const LEVELS: { level: number; name: string; adds: string }[] = [
  { level: 1, name: 'Rookie', adds: 'Pass Line, Odds and Place 6 & 8: the whole game, the best bets, and the numbers.' },
  { level: 2, name: 'Regular', adds: 'The Field (one roll) and Come' },
  { level: 3, name: 'Pro', adds: 'Don’t Pass and Don’t Come: betting against the shooter' },
  { level: 4, name: 'High roller', adds: 'Hardways and Place 4, 5, 9, 10' },
  { level: 5, name: 'Pit boss', adds: 'The one-roll bets: Any 7, Any Craps, Yo, Aces, Boxcars' },
];

export function levelName(level: number): string {
  return LEVELS[Math.max(1, Math.min(5, level)) - 1].name;
}

// Whether a bet can go down now: unlocked, its timing right, and odds only
// over their line bet.
export function canPlace(b: BetInfo, opts: { level: number; point: number | null; table: Partial<Record<string, number>> }): boolean {
  if (b.level > opts.level) return false;
  if (b.when === 'comeout' && opts.point != null) return false;
  if (b.when === 'point' && opts.point == null) return false;
  if (b.needs && !(opts.table[b.needs] ?? 0)) return false;
  return true;
}

// The odds a line bet can take, by the point (the most that pays whole chips
// is the server's business; this is only for the buttons).
export function oddsPays(point: number): string {
  return point === 4 || point === 10 ? '2 to 1' : point === 5 || point === 9 ? '3 to 2' : '6 to 5';
}

const WORD: Record<number, string> = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten', 11: 'Eleven', 12: 'Twelve' };

// The stickman's call for a roll ("Six, the hard way!", "Seven out!").
export function callFor(d1: number, d2: number, pointBefore: number | null): string {
  const t = d1 + d2;
  if (pointBefore != null && t === 7) return 'Seven out!';
  if (pointBefore != null && t === pointBefore) return `${WORD[t]}! Point made`;
  if (pointBefore == null && (t === 7 || t === 11)) return `${WORD[t]}, winner!`;
  if (pointBefore == null && (t === 2 || t === 3 || t === 12)) return `${WORD[t]}, craps!`;
  if (pointBefore == null) return `${WORD[t]} is the point`;
  if (d1 === d2 && t >= 4 && t <= 10) return `${WORD[t]}, the hard way`;
  return t === 11 ? 'Yo, eleven!' : `${WORD[t]}`;
}

// Training's plain words under the table for the roll just made.
export function explain(d1: number, d2: number, pointBefore: number | null, pointAfter: number | null): string {
  const t = d1 + d2;
  if (pointBefore == null) {
    if (t === 7 || t === 11) return `${t} on the come-out: the Pass Line wins. The next roll is a new come-out.`;
    if (t === 2 || t === 3 || t === 12) return `${t} on the come-out is craps: the Pass Line loses${t === 12 ? ' (Don’t Pass pushes on 12)' : ''}. Still a come-out.`;
    return `${t} is the point. Now roll a ${t} before a 7. Back your Pass Line with Odds: ${oddsPays(t)}, the best bet on the table.`;
  }
  if (t === 7) return 'A 7 before the point is a seven-out: the Pass Line and Odds lose, Don’t Pass wins. The next roll is a come-out.';
  if (t === pointBefore) return `${t} again before a 7: point made. Pass Line pays 1 to 1 and Odds ${oddsPays(t)}. Next is a come-out.`;
  return `${t} doesn’t settle the Pass Line: you still need a ${pointBefore} before a 7.${pointAfter == null ? '' : ' Place bets and Come bets on that number pay.'}`;
}

// A bet's name, a come bet on its number too ("Come 6").
export function spotName(id: string): string {
  const m = /^(come|dontcome)_(\d+)$/.exec(id);
  if (m) return `${m[1] === 'come' ? 'Come' : 'Don’t Come'} ${m[2]}`;
  return (BET_BY_ID as Record<string, BetInfo | undefined>)[id]?.name ?? id;
}

// What a roll did to each bet, in a few words: "Pass Line +25", "Field −10",
// "Come moves to 6".
export function resultWords(results: { bet: string; stake: number; outcome: string; profit: number; to: string | null }[]): string[] {
  return results.map((r) => {
    const n = spotName(r.bet);
    if (r.outcome === 'win') return `${n} +${r.profit}`;
    if (r.outcome === 'lose') return `${n} −${r.stake}`;
    if (r.outcome === 'push') return `${n} back`;
    const to = r.to ? /_(\d+)$/.exec(r.to)?.[1] : null;
    return to ? `${n} moves to ${to}` : `${n} stays up`;
  });
}

export const CHIP_VALUES = [5, 25, 100, 500] as const;
