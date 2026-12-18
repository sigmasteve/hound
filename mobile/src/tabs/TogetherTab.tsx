import React, { useCallback, useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FlagPennantIcon, PersonSimpleHikeIcon, UsersThreeIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { withAlpha } from '../theme/tokens';
import { FriendsScreen } from '../screens/FriendsScreen';
import { ClubsScreen } from '../screens/ClubsScreen';
import { PackFunHubScreen } from '../packFun/PackFunHubScreen';
import { getClubsBadge, onClubsBadgeChanged } from '../clubs/clubsApi';
import { isSupabaseConfigured } from '../lib/supabase';
import { useTheme } from '../theme/ThemeContext';
import type { RootStackParamList, TogetherPart } from '../navigation/types';
import { TabSwitch } from './TabSwitch';
import { tabColor } from './tabColors';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// The Together tab (the five tabs, Dec 2026; Nav4 on the design canvas) is
// people (0434; Steve, Dec 2026, after a user asked for "clear lines of what's
// the difference between Friends, Club, community and packs"; TP1-TP5 on the
// design canvas): Friends, Clubs and Meet ups (Pack Activities: moving
// together, live), each with one line saying what it is. Community challenges
// live in Games → Join. All in the tab's blue; Clubs carries the clubs badge
// (new club challenges, invites and public clubs).
const LINES: Record<TogetherPart, string> = {
  friends: 'People you know: their walks and runs, cheers and chats',
  clubs: 'Groups around a sport, place or team: their games, chat and races',
  meetups: 'Meet up and move together, live: walks, hikes and rides',
};

export function TogetherTab({ nav, part, onPart }: { nav: Nav; part: TogetherPart; onPart: (p: TogetherPart) => void }) {
  const { mode, colors } = useTheme();
  const blue = tabColor('together', mode);
  const [clubsNew, setClubsNew] = useState(0);
  const refresh = useCallback(() => {
    if (!isSupabaseConfigured) return;
    getClubsBadge()
      .then(setClubsNew)
      .catch(() => {});
  }, []);
  useFocusEffect(refresh);
  useEffect(() => onClubsBadgeChanged(refresh), [refresh]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => st === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  return (
    <View style={{ flex: 1 }}>
      <TabSwitch
        value={part}
        onChange={onPart}
        options={[
          { value: 'friends', label: 'Friends', color: blue, Icon: UsersThreeIcon },
          { value: 'clubs', label: 'Clubs', color: blue, Icon: FlagPennantIcon, count: part === 'clubs' ? 0 : clubsNew },
          { value: 'meetups', label: 'Meet ups', color: blue, Icon: PersonSimpleHikeIcon },
        ]}
      />
      <Text style={{ fontSize: 12.5, color: withAlpha(colors.text, 0.6), paddingHorizontal: 18, paddingBottom: 2, marginTop: -2 }}>{LINES[part]}</Text>
      {part === 'friends' && (
        <FriendsScreen
          onOpenFriend={(friend) =>
            nav.navigate('FriendDetail', {
              friendshipId: friend.friendshipId,
              friendUserId: friend.userId,
              friendName: friend.name,
              friendInitials: friend.initials,
              friendFrameId: friend.frameId,
              friendBackgroundId: friend.backgroundId,
              friendIconId: friend.iconId,
            })
          }
        />
      )}
      {part === 'clubs' && (
        <ClubsScreen
          part="clubs"
          onOpenClub={(clubId) => nav.navigate('Club', { clubId })}
          onStartClub={() => nav.navigate('StartClub')}
          onOpenChallenge={(challengeId) => nav.navigate('ChallengeDetail', { challengeId })}
          onJoinCode={(code) => nav.navigate('JoinCode', { code })}
          onPublish={() => nav.navigate('Create', { community: true })}
          onOpenPackFun={(packId) => nav.navigate('PackFun', { packId })}
          onStartPackFun={() => nav.navigate('PackFunStart')}
          onSeeAll={() => nav.navigate('YourClubs')}
        />
      )}
      {part === 'meetups' && (
        <PackFunHubScreen
          embedded
          onBack={() => onPart('friends')}
          onOpen={(packId) => nav.navigate('PackFun', { packId })}
          onStart={() => nav.navigate('PackFunStart')}
        />
      )}
    </View>
  );
}
