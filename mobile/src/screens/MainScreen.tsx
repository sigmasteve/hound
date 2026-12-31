import { noteTab } from '../usage/timeInApp';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useMemo, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { HoundLadderSheet } from '../kennel/HoundLadderSheet';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { TopNav } from '../components/TopNav';
import { TabBar } from '../components/TabBar';
import { useTheme } from '../theme/ThemeContext';
import type { MainTab, MainTabParam, MoveSide, RootStackParamList, TogetherPart } from '../navigation/types';
import { HomeScreen, type HomeDestination } from './HomeScreen';
import { ChallengesScreen } from './ChallengesScreen';
import { MoveTab } from '../tabs/MoveTab';
import { TogetherTab } from '../tabs/TogetherTab';
import { HoundTab } from '../tabs/HoundTab';
import { tabArea, tabTarget } from '../tabs/mainTabs';
import { startBackgroundSync } from '../background';
import { useAppSync } from '../challenges/appSync';
import { useHealthAskAgain } from '../health/askAgain';
import { useHealthProvider } from '../health/HealthContext';

type Props = NativeStackScreenProps<RootStackParamList, 'Main'>;

// Which side of Move and Together showed last, kept on the phone.
const MOVE_SIDE_KEY = 'hound.tabs.moveSide';
const TOGETHER_KEY = 'hound.tabs.together';

export function MainScreen({ route, navigation }: Props) {
  const first = tabTarget(route.params?.tab ?? 'home');
  const [tab, setTab] = useState<MainTab>(first.tab);
  const [moveSide, setMoveSideState] = useState<MoveSide>(first.move ?? 'move');
  const [together, setTogetherState] = useState<TogetherPart>(first.together ?? 'friends');
  // Games → Join on a chip, once (an old 'community' link or push).
  const [joinOpen, setJoinOpen] = useState<'community' | 'games' | null>(first.join ?? null);
  const setMoveSide = (s: MoveSide) => {
    setMoveSideState(s);
    AsyncStorage.setItem(MOVE_SIDE_KEY, s).catch(() => {});
  };
  const setTogether = (p: TogetherPart) => {
    setTogetherState(p);
    AsyncStorage.setItem(TOGETHER_KEY, p).catch(() => {});
  };
  useEffect(() => {
    // Only when the opening tab didn't name a side.
    if (!first.move)
      AsyncStorage.getItem(MOVE_SIDE_KEY)
        .then((v) => (v === 'move' || v === 'fast') && setMoveSideState(v))
        .catch(() => {});
    if (!first.together)
      AsyncStorage.getItem(TOGETHER_KEY)
        // A side kept from before 0434: Pack is Meet ups, Community left for Games.
        .then((v) => (v === 'friends' || v === 'clubs' || v === 'meetups' ? setTogetherState(v) : v === 'pack' && setTogetherState('meetups')))
        .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A tab by any name (mainTabs.ts), and the side it names.
  const go = (t: MainTabParam) => {
    const to = tabTarget(t);
    setTab(to.tab);
    if (to.move) setMoveSide(to.move);
    if (to.together) setTogether(to.together);
    if (to.join) setJoinOpen(to.join);
  };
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
    go(want);
    navigation.setParams({ tab: undefined });
  }, [route.params?.tab]);

  // Time in Hound (0310) splits each visit by tab, and Move's and
  // Together's sides apart.
  useEffect(() => noteTab(tabArea(tab, moveSide, together)), [tab, moveSide, together]);

  // Main only shows once someone is signed in: from here on the phone may
  // sync in the background.
  useEffect(() => {
    startBackgroundSync();
  }, []);
  // And while it's open, steps reach every challenge whichever tab or
  // screen is showing (appSync.ts), not only from Today.
  const healthProvider = useHealthProvider();
  useAppSync(healthProvider);
  // An iPhone whose Hound has no answer from Apple Health on Steps (a
  // reinstall, a new phone) is asked again (0474).
  useHealthAskAgain(healthProvider);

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
    else if (dest === 'pupUp') navigation.navigate('PupUp');
    // Globals left off Today (MoreGlobalsFlag): Games → Join, on Games.
    else if (dest === 'gamesJoin') {
      setTab('games');
      setJoinOpen('games');
    }
    else go(dest);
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
        onStreakGo={(to) => {
          if (to === 'record') navigation.navigate('Record');
          else if (to === 'fasting') navigation.navigate('Fasting', undefined);
          else if (to === 'breathe') navigation.navigate('Breathe', { place: 'streak' });
          else if (to === 'pairs') navigation.navigate('PairStreaks');
          else setTab('games');
        }}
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
        {tab === 'move' && <MoveTab nav={navigation} side={moveSide} onSide={setMoveSide} />}
        {tab === 'games' && (
          <ChallengesScreen
            openJoin={joinOpen}
            onJoinOpened={() => setJoinOpen(null)}
            onMakeCommunity={() => navigation.navigate('Create', { community: true })}
            onOpenChallenge={(challengeId) => navigation.navigate('ChallengeDetail', { challengeId })}
            onCreate={() => navigation.navigate('Create')}
            onStart={(kind) => navigation.navigate('Create', { kind })}
            // Games → Start: the game's picked, so Create opens at Set the rules.
            onPickGame={(kind, o) => navigation.navigate('Create', { kind, startAtRules: true, pinballDuel: o.pinballDuel })}
            onOpenClub={(clubId) => navigation.navigate('Club', { clubId })}
            onOpenPack={(packId) => navigation.navigate('PackFun', { packId })}
            onTeamCode={() => navigation.navigate('TeamCode')}
            onOpenSniff={() => navigation.navigate('DailySniff', { from: 'games' })}
          />
        )}
        {tab === 'together' && <TogetherTab nav={navigation} part={together} onPart={setTogether} />}
        {tab === 'hound' && (
          <HoundTab
            nav={navigation}
            onGoMove={(side) => go(side)}
            onGoTogether={(part) => go(part)}
            onOpenLevel={() => setLadderOpen(true)}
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
