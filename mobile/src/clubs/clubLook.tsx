import React from 'react';
import { View } from 'react-native';
import { BicycleIcon, HourglassMediumIcon, MountainsIcon, PersonSimpleRunIcon, PersonSimpleSwimIcon, PersonSimpleWalkIcon, TrophyIcon, UsersThreeIcon } from 'phosphor-react-native';
import type { ClubColor, ClubSport } from './clubsApi';
import type { ChallengeKind } from '../challenges/types';
import { kindIcon } from '../data/challengeIcons';

// How a club looks: its sport's icon on a badge of its colour.

export const CLUB_SPORTS: { id: ClubSport; name: string; Icon: React.ComponentType<any> }[] = [
  { id: 'running', name: 'Running', Icon: PersonSimpleRunIcon },
  { id: 'cycling', name: 'Cycling', Icon: BicycleIcon },
  { id: 'walking', name: 'Walking', Icon: PersonSimpleWalkIcon },
  { id: 'hiking', name: 'Hiking', Icon: MountainsIcon },
  { id: 'swimming', name: 'Swimming', Icon: PersonSimpleSwimIcon },
  { id: 'mixed', name: 'Mixed', Icon: UsersThreeIcon },
  // An Intermittent Fasting club (0261).
  { id: 'fasting', name: 'Fasting', Icon: HourglassMediumIcon },
  // A club for games (0386): it picks its games, and its badge takes the first one's icon.
  { id: 'sports', name: 'Sports', Icon: TrophyIcon },
];

export const CLUB_COLORS: Record<ClubColor, string> = {
  orange: '#f08a24',
  blue: '#4f7ae5',
  green: '#3fb37f',
  purple: '#8b6fd6',
  red: '#e5484d',
  teal: '#1fa3a3',
};

export function sportName(sport: ClubSport): string {
  return CLUB_SPORTS.find((s) => s.id === sport)?.name ?? 'Club';
}

// A club with games picked shows its first game's icon (0386).
export function ClubBadge({ sport, color, size = 40, games }: { sport: ClubSport; color: ClubColor; size?: number; games?: ChallengeKind[] }) {
  const Icon = (games && games.length > 0 ? kindIcon(games[0]) : null) ?? CLUB_SPORTS.find((s) => s.id === sport)?.Icon ?? UsersThreeIcon;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: CLUB_COLORS[color] ?? CLUB_COLORS.orange, alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={size * 0.56} color="#ffffff" weight="fill" />
    </View>
  );
}

// "Running · Austin, TX · 48 members"
export function clubMeta(c: { sport: ClubSport; city: string | null; members: number }): string {
  return [sportName(c.sport), c.city, `${c.members} ${c.members === 1 ? 'member' : 'members'}`].filter(Boolean).join(' · ');
}
