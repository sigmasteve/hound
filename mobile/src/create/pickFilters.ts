import type { ChallengeKind } from '../data/sampleData';
import { KIND_INFO, THREE_D_KINDS } from '../discover/discoverCatalog';

// "Pick the game" in Create, made findable (Steve, Dec 2026: "clicking New
// Challenge is a daunting task, there's over 20 options. We MUST have an
// easier way for folks to find / search / filter for a challenge that they
// want and only display ones that they search for and have enough bones
// for"; option A of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): a search,
// who's playing and what kind. A game new to Create joins WHO and WHAT.

export type PickWho = 'me' | 'two' | 'group' | 'teams';
export type PickWhat = 'races' | 'sports' | 'games' | 'habits' | '3d';

export const WHO_NAMES: [PickWho, string][] = [
  ['me', 'Just me'],
  ['two', 'Me + 1'],
  ['group', 'A group'],
  ['teams', 'Teams'],
];
export const WHAT_NAMES: [PickWhat, string][] = [
  ['races', 'Races'],
  ['sports', 'Sports'],
  ['games', 'Board & casino'],
  ['habits', 'Habits'],
  ['3d', '3D'],
];

// Who can play each game: on your own (or against bots), one on one, a
// group, or teams (a team game is a group's too: it splits into teams).
const WHO: Partial<Record<ChallengeKind, PickWho[]>> = {
  golf: ['me', 'two', 'group'],
  puttputt: ['me', 'two', 'group'],
  ramproll: ['me', 'two', 'group'],
  pinball: ['me', 'two', 'group'],
  range: ['me', 'two', 'group'],
  dunk: ['me', 'two', 'group'],
  craps: ['me', 'group'],
  hoops: ['teams', 'group'],
  baseball: ['teams', 'group'],
  horse: ['two'],
  chess: ['two', 'me'],
  tictacgo: ['two'],
  rally: ['two', 'teams'],
  bout: ['two'],
  steps: ['me', 'two', 'group'],
  distance: ['group', 'two'],
  journey: ['me', 'two', 'group'],
  roulette: ['me', 'two', 'group'],
  slots: ['me', 'group', 'teams'],
  bullseye: ['me', 'two', 'group'],
  longshot: ['me', 'two', 'group'],
  hunt: ['two', 'group'],
  tag: ['group'],
  bingo: ['me', 'two', 'group'],
  houndopoly: ['group', 'two'],
  soccer: ['teams', 'group'],
  cricket: ['teams', 'group'],
  packs: ['teams', 'group'],
  streak: ['me', 'two', 'group'],
  seventyfive: ['me', 'two', 'group'],
  checklist: ['me', 'two', 'group'],
  // Global games: everyone.
  derby: ['group'],
  shootout: ['group'],
  football: ['group'],
  bowling: ['group'],
  breakaway: ['group'],
  nets: ['group'],
  threept: ['group'],
  titlebout: ['group'],
  doors: ['group'],
};

// What kind of game it is (3D is THREE_D_KINDS, across these).
const WHAT: Partial<Record<ChallengeKind, Exclude<PickWhat, '3d'>>> = {
  steps: 'races',
  distance: 'races',
  journey: 'races',
  hunt: 'races',
  tag: 'races',
  golf: 'sports',
  puttputt: 'sports',
  ramproll: 'sports',
  pinball: 'sports',
  range: 'sports',
  hoops: 'sports',
  baseball: 'sports',
  horse: 'sports',
  rally: 'sports',
  bout: 'sports',
  soccer: 'sports',
  cricket: 'sports',
  bullseye: 'sports',
  longshot: 'sports',
  derby: 'sports',
  shootout: 'sports',
  football: 'sports',
  bowling: 'sports',
  breakaway: 'sports',
  nets: 'sports',
  threept: 'sports',
  dunk: 'sports',
  titlebout: 'sports',
  chess: 'games',
  tictacgo: 'games',
  roulette: 'games',
  slots: 'games',
  craps: 'games',
  bingo: 'games',
  houndopoly: 'games',
  packs: 'games',
  streak: 'habits',
  seventyfive: 'habits',
  checklist: 'habits',
  doors: 'habits',
};

// More words people search for, beyond the name and the lines Create shows.
const WORDS: Partial<Record<ChallengeKind, string>> = {
  ramproll: 'skee ball skeeball arcade rings ramp',
  pinball: 'pinball flipper flippers arcade multiball jackpot',
  range: 'driving range golf targets bucket bay top tee',
  puttputt: 'mini golf putt putt windmill',
  bowling: 'bowling lanes pins strike',
  shootout: 'soccer penalty kicks football goal',
  football: 'american football punt pass kick',
  breakaway: 'football kickoff return run',
  nets: 'cricket nets batting bowling learn over india',
  threept: 'three point 3-point contest shootout basketball hoops arc money ball rack 3d',
  dunk: 'dunk contest slam basketball hoops windmill tomahawk 360 judges swipe 3d',
  bout: 'boxing punch',
  titlebout: 'boxing punch belt',
  rally: 'badminton tennis',
  chess: 'board',
  slots: 'casino slot machine',
  craps: 'craps dice casino vegas pass line odds table chips 3d',
  roulette: 'casino wheel spin',
  longshot: 'shooting target rifle',
  bullseye: 'archery bow arrow target',
  hunt: 'chase tag runner',
  seventyfive: '75 hard',
  derby: 'baseball home run',
};

const INFO_WORDS = new Map(KIND_INFO.map((i) => [i.kind, i.words.join(' ')] as const));

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export interface PickFilter {
  query: string;
  who: PickWho | null;
  what: PickWhat | null;
}

export const pickFiltering = (f: PickFilter) => !!f.query.trim() || f.who != null || f.what != null;

// Every word of the search somewhere in the game's name, its lines or its
// search words; and its who and its kind, when picked.
export function pickMatches(kind: ChallengeKind, f: PickFilter, text: string[]): boolean {
  if (f.who && !(WHO[kind] ?? ['group']).includes(f.who)) return false;
  if (f.what === '3d' ? !THREE_D_KINDS.has(kind) : f.what && WHAT[kind] !== f.what) return false;
  const words = norm(f.query).split(' ').filter(Boolean);
  if (words.length === 0) return true;
  const hay = norm([...text, WORDS[kind] ?? '', INFO_WORDS.get(kind) ?? '', THREE_D_KINDS.has(kind) ? '3d' : ''].join(' '));
  return words.every((w) => hay.includes(w));
}

// A game's kind (Races, Sports, Board & casino, Habits), for Admin's Game
// levels "Set all".
export function whatOf(kind: ChallengeKind): Exclude<PickWhat, '3d'> | null {
  return WHAT[kind] ?? null;
}
