import { noteTab } from '../usage/timeInApp';
import React, { useEffect, useMemo, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { HoundLadderSheet } from '../kennel/HoundLadderSheet';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { TopNav } from '../components/TopNav';
import { TabBar } from '../components/TabBar';
import { useTheme } from '../theme/ThemeContext';
import type { MainTab, RootStackParamList } from '../navigation/types';
import { HomeScreen, type HomeDestination } from './HomeScreen';
import { ChallengesScreen } from './ChallengesScreen';
import { FriendsScreen } from './FriendsScreen';
import { ClubsScreen } from './ClubsScreen';
import { YouScreen } from './YouScreen';
import { startBackgroundSync } from '../background';
import { useAppSync } from '../challenges/appSync';
import { useHealthProvider } from '../health/HealthContext';

type Props = NativeStackScreenProps<RootStackParamList, 'Main'>;

export function MainScreen({ route, navigation }: Props) {
  const [tab, setTab] = useState<MainTab>(route.params?.tab ?? 'home');
  // The hound's ladder, from the level chip (HoundLadderSheet).
  const [ladderOpen, setLadderOpen] = useState(false);
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // Main stays mounted for the app's lifetime, so a second `navigate('Main',
  // { tab })` while it's already on the stack (e.g. Hunt's "All challenges"
  // button) only updates route.params — it doesn't remount the screen, so
  // the initial useState value above won't see it. Sync explicitly instead.
  // The param is cleared every time, even when it names the tab already
  // showing: left in place, the next `popTo('Main', { tab: 'home' })` (the
  // house, HomeButton) sets the same value, the effect doesn't run, and
  // Main stays on whatever tab was picked by hand since (You, in Steve's
  // recording, Dec 2026).
  useEffect(() => {
    const want = route.params?.tab;
    if (!want) return;
    if (want !== tab) setTab(want);
    navigation.setParams({ tab: undefined });
  }, [route.params?.tab]);

  // Time in Hound (0310) splits each visit by tab.
  useEffect(() => noteTab(tab), [tab]);

  // Main only shows once someone is signed in: from here on the phone may
  // sync in the background.
  useEffect(() => {
    startBackgroundSync();
  }, []);
  // And while it's open, steps reach every challenge whichever tab or
  // screen is showing (appSync.ts), not only from Today.
  useAppSync(useHealthProvider());

  // Today links to a tab, or to a screen that used to be one.
  const goFromHome = (dest: HomeDestination) => {
    if (dest === 'stats') navigation.navigate('Stats');
    else if (dest === 'healthData') navigation.navigate('HealthData');
    else if (dest === 'goals') navigation.navigate('Goals');
    else if (dest === 'kennel') navigation.navigate('Kennel');
    else if (dest === 'setup') navigation.navigate('Setup', { resume: true });
    else if (dest === 'journey') navigation.navigate('Journey');
    else if (dest === 'settings') navigation.navigate('Settings');
    else if (dest === 'fetchTrail') navigation.navigate('FetchTrail');
    else if (dest === 'bonePile') navigation.navigate('BonePile');
    else setTab(dest);
  };

  return (
    <View style={styles.root}>
      <TopNav
        tab={tab}
        onHome={() => setTab('home')}
        onOpenLevel={() => setLadderOpen(true)}
        onOpenBones={() => navigation.navigate('Locker')}
        onAdmin={() => navigation.navigate('Admin')}
        onOrgManagement={(organizationId) =>
          organizationId
            ? navigation.navigate('OrgDetail', { organizationId })
            : navigation.navigate('OrgManagement')
        }
      />
      <View style={styles.content}>
        {tab === 'home' && (
          <HomeScreen
            onOpenChallenge={(challengeId) => navigation.navigate('ChallengeDetail', { challengeId })}
            onGoTab={goFromHome}
            onOpenAchievements={() => navigation.navigate('Achievements')}
            onOpenPackFun={(packId) => navigation.navigate('PackFun', { packId })}
            onOpenAction={(route) => (navigation.navigate as (n: string, p?: unknown) => void)(route[0], route[1])}
          />
        )}
        {tab === 'challenges' && (
          <ChallengesScreen
            onOpenChallenge={(challengeId) => navigation.navigate('ChallengeDetail', { challengeId })}
            onCreate={() => navigation.navigate('Create')}
            onStart={(kind) => navigation.navigate('Create', { kind })}
          />
        )}
        {tab === 'clubs' && (
          <ClubsScreen
            onOpenClub={(clubId) => navigation.navigate('Club', { clubId })}
            onStartClub={() => navigation.navigate('StartClub')}
            onOpenChallenge={(challengeId) => navigation.navigate('ChallengeDetail', { challengeId })}
            onJoinCode={(code) => navigation.navigate('JoinCode', { code })}
            onPublish={() => navigation.navigate('Create', { community: true })}
            onOpenPackFun={(packId) => navigation.navigate('PackFun', { packId })}
            onStartPackFun={() => navigation.navigate('PackFunStart')}
            onSeeAll={() => navigation.navigate('YourClubs')}
          />
        )}
        {tab === 'friends' && (
          <FriendsScreen
            onOpenFriend={(friend) =>
              navigation.navigate('FriendDetail', {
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
        {tab === 'you' && (
          <YouScreen
            onOpenGoals={() => navigation.navigate('Goals')}
            onOpenStats={() => navigation.navigate('Stats')}
            onOpenAchievements={() => navigation.navigate('Achievements')}
            onOpenLocker={() => navigation.navigate('Locker')}
            onOpenKennel={() => navigation.navigate('Kennel')}
            onOpenJourney={() => navigation.navigate('Journey')}
            onPickJourney={() => navigation.navigate('JourneyPicker')}
            onOpenPackFun={() => navigation.navigate('PackFunHub')}
            onOpenHealthData={() => navigation.navigate('HealthData')}
            onOpenMove={() => navigation.navigate('Move')}
            onOpenMoveLog={() => navigation.navigate('Move', { log: true })}
            onOpenSnack={() => navigation.navigate('MoveSnack', { source: 'self' })}
            onOpenFasting={() => navigation.navigate('Fasting')}
            onOpenFastingBoard={() => navigation.navigate('FastingBoard')}
            onOpenSettings={() => navigation.navigate('Settings')}
            onOpenHelp={() => navigation.navigate('Help')}
            onOpenTeamCode={() => navigation.navigate('TeamCode')}
            onOpenRivalry={(rivalryId) => navigation.navigate('Rivalry', { rivalryId })}
          />
        )}
      </View>
      {ladderOpen && (
        <HoundLadderSheet
          onClose={() => setLadderOpen(false)}
          onOpenKennel={() => {
            setLadderOpen(false);
            navigation.navigate('Kennel');
          }}
        />
      )}
      <TabBar
        active={tab}
        onSelect={(next) => {
          // A field on the old tab is about to go; take its keyboard with it.
          Keyboard.dismiss();
          setTab(next);
        }}
      />
    </View>
  );
}

function makeStyles(colors: { bg: string }) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    content: { flex: 1 },
  });
}
