import type { ClubSport, ClubTabRow } from './clubsApi';
import { CHALLENGE_TYPES } from '../data/sampleData';

const gameName = (g: { kind: string; name: string }) => CHALLENGE_TYPES.find((t) => t.id === g.kind)?.name ?? g.name;

// The Clubs tab with many clubs (0407; Steve, Dec 2026, option D of the
// "Clubs tab with many clubs" row on claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY):
// pinned clubs up front, Something new, and the rest one tap away in Your
// clubs (search and a chip per type). Pure, so the tab and the list agree.

// The type chips: Walking, Hiking and Cycling share one (Steve: "can share one group").
export type ClubGroup = 'sports' | 'running' | 'onfoot' | 'swimming' | 'fasting' | 'mixed';
export const CLUB_GROUPS: { id: ClubGroup; label: string; sports: ClubSport[] }[] = [
  { id: 'sports', label: 'Sports', sports: ['sports'] },
  { id: 'running', label: 'Running', sports: ['running'] },
  { id: 'onfoot', label: 'Walk, hike & ride', sports: ['walking', 'hiking', 'cycling'] },
  { id: 'swimming', label: 'Swimming', sports: ['swimming'] },
  { id: 'fasting', label: 'Fasting', sports: ['fasting'] },
  { id: 'mixed', label: 'Mixed', sports: ['mixed'] },
];
export function groupOf(sport: ClubSport): ClubGroup {
  return CLUB_GROUPS.find((g) => g.sports.includes(sport))?.id ?? 'mixed';
}

// Something new: challenges posted to the club since you last opened it
// that you haven't joined (club_row's new, which the tab's badge counts).
export const isNew = (c: ClubTabRow) => c.fresh > 0 && !c.muted;

const RACE: Record<string, string> = { '5k': '5K', '10k': '10K', half: 'Half', marathon: 'Marathon', any: 'Any race' };

// One line for what's going on in the club, instead of "Mixed · 7 members · owner".
export function clubLine(c: ClubTabRow): { text: string; hot: boolean } {
  if (isNew(c)) return { text: `${c.fresh} new ${c.fresh === 1 ? 'challenge' : 'challenges'} to join`, hot: true };
  if (c.playing.length === 1) return { text: `${gameName(c.playing[0])} · on now`, hot: false };
  if (c.playing.length > 1) return { text: `${gameName(c.playing[0])} + ${c.playing.length - 1} more on now`, hot: false };
  if (c.open > 0) return { text: `${c.open} open to join`, hot: false };
  if (c.raceGroup) return { text: `Race group · ${RACE[c.raceGroup] ?? c.raceGroup}${c.training > 0 ? ` · ${c.training} training` : ''}`, hot: false };
  if (c.sport === 'fasting' && c.fastingNow > 0) return { text: `${c.fastingNow} fasting now`, hot: false };
  return { text: `${c.members} ${c.members === 1 ? 'member' : 'members'}`, hot: false };
}

// Something new first (the most first), then A to Z.
export function byNewThenName(a: ClubTabRow, b: ClubTabRow): number {
  const n = (isNew(b) ? b.fresh : 0) - (isNew(a) ? a.fresh : 0);
  return n !== 0 ? n : a.name.localeCompare(b.name);
}

export function pinnedOf(clubs: ClubTabRow[]): ClubTabRow[] {
  return clubs.filter((c) => c.pinnedAt).sort((a, b) => (a.pinnedAt ?? '').localeCompare(b.pinnedAt ?? ''));
}

// With this many clubs or fewer the tab lists them all (pinned first), no See all.
export const SHOW_ALL_UP_TO = 4;
export const MAX_PINS = 3;
