import React, { useCallback, useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FlagPennantIcon, MegaphoneIcon, PersonSimpleHikeIcon, UsersThreeIcon } from 'phosphor-react-native';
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

// The Together tab (the five tabs, Dec 2026; Nav4 on the design canvas):
// Friends and Clubs were two tabs; now they're one, with Community
// challenges and Pack Activities as its other two sides. All in the tab's
// blue; Clubs carries the clubs badge (new club challenges and public
// clubs), Community its new ones.
export function TogetherTab({ nav, part, onPart }: { nav: Nav; part: TogetherPart; onPart: (p: TogetherPart) => void }) {
  const { mode } = useTheme();
  const blue = tabColor('together', mode);
  const [community, setCommunity] = useState(0);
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
  // The clubs badge counts the new community ones too (0306): what's left is
  // the clubs' own.
  const clubsOnly = Math.max(0, clubsNew - community);

  return (
    <View style={{ flex: 1 }}>
      <TabSwitch
        value={part}
        onChange={onPart}
        options={[
          { value: 'friends', label: 'Friends', color: blue, Icon: UsersThreeIcon },
          { value: 'clubs', label: 'Clubs', color: blue, Icon: FlagPennantIcon, count: part === 'clubs' ? 0 : clubsOnly },
          { value: 'community', label: 'Community', color: blue, Icon: MegaphoneIcon, count: part === 'community' ? 0 : community },
          { value: 'pack', label: 'Pack', color: blue, Icon: PersonSimpleHikeIcon },
        ]}
      />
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
      {(part === 'clubs' || part === 'community') && (
        <ClubsScreen
          part={part}
          onCommunityNew={setCommunity}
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
      {part === 'pack' && (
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
