import { CLUB_QUICK_KINDS } from '../clubs/clubsApi';
import { ChartLineUpIcon, CompassIcon, HeartbeatIcon, TargetIcon } from 'phosphor-react-native';
import { noteRoute, useTimeInApp } from '../usage/timeInApp';
import { frameForRoute } from '../web/wideFrame';
import { markFreshStart } from '../onboarding/freshStart';
import { StepsWordProvider } from '../challenges/stepsWord';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView } from '../components/LoadingView';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, DefaultTheme, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import type { RootStackParamList } from './types';
import { MainScreen } from '../screens/MainScreen';
import { CreateScreen } from '../screens/CreateScreen';
import { ChallengeDetailScreen } from '../screens/ChallengeDetailScreen';
import { FriendDetailScreen } from '../screens/FriendDetailScreen';
import { LockerScreen } from '../screens/LockerScreen';
import { KennelScreen } from '../screens/KennelScreen';
import { JourneyScreen } from '../screens/JourneyScreen';
import { JourneyPickerScreen } from '../screens/JourneyPickerScreen';
import { AdminScreen } from '../screens/AdminScreen';
import { AdminUserDetailScreen } from '../screens/AdminUserDetailScreen';
import { OrgManagementScreen } from '../screens/OrgManagementScreen';
import { OrgDetailScreen } from '../screens/OrgDetailScreen';
import { HelpScreen } from '../screens/HelpScreen';
import { AchievementsScreen } from '../screens/AchievementsScreen';
import { DiscoverScreen } from '../screens/DiscoverScreen';
import { JoinCodeScreen } from '../screens/JoinCodeScreen';
import { ClubScreen } from '../screens/ClubScreen';
import { StartClubScreen } from '../screens/StartClubScreen';
import { ClubGameStartScreen } from '../screens/ClubGameStartScreen';
import { YourClubsScreen } from '../screens/YourClubsScreen';
import { PackFunHubScreen } from '../packFun/PackFunHubScreen';
import { PackFunStartScreen } from '../packFun/PackFunStartScreen';
import { PackFunScreen } from '../packFun/PackFunScreen';
import { FastingScreen } from '../fasting/FastingScreen';
import { BreathlessScreen } from '../screens/BreathlessScreen';
import { RecordScreen } from '../record/RecordScreen';
import { FetchTrailScreen } from '../fetchTrail/FetchTrailScreen';
import { BonePileScreen } from '../bonePile/BonePileScreen';
import { PupUpScreen } from '../pupUp/PupUpScreen';
import { DailySniffScreen } from '../dailySniff/DailySniffScreen';
import { YearRecapScreen } from '../yearRecap/YearRecapScreen';
import { TrailShopScreen } from '../fetchTrail/TrailShopScreen';
import { RecordingsScreen } from '../record/RecordingsScreen';
import { FriendsListScreen } from '../together/FriendsListScreen';
import { SocialRecordingScreen } from '../together/SocialRecordingScreen';
import { ChatsScreen } from '../together/ChatsScreen';
import { ChatScreen } from '../together/ChatScreen';
import { TrainPlanScreen } from '../train/TrainPlanScreen';
import { TrainSetupScreen } from '../train/TrainSetupScreen';
import { cachedRaceState } from '../train/trainApi';
import { MoveRankScreen } from '../rank/MoveRankScreen';
import { RepsScreen } from '../reps/RepsScreen';
import { HAS_3D, HAS_POSE } from '../health/nativeBuild';
import { FastingGameScreen } from '../fasting/FastingGameScreen';
import { FastingBoardScreen } from '../fasting/FastingBoardScreen';
import { MoveScreen } from '../move/MoveScreen';
import { MoveSnackScreen } from '../move/MoveSnackScreen';
import { MoveTogetherScreen } from '../move/MoveTogetherScreen';
import { MoveRoutineScreen } from '../move/MoveRoutineScreen';
import { BreatheScreen } from '../breathe/BreatheScreen';
import { BreatheSessionScreen } from '../breathe/BreatheSessionScreen';
import { BeStillSessionScreen } from '../still/BeStillSessionScreen';
import { MoveStrengthScreen } from '../move/MoveStrengthScreen';
import { FastingPackScreen } from '../fasting/FastingPackScreen';
import { GolfPlayScreen } from '../screens/GolfPlayScreen';
import { HoopsShootScreen } from '../screens/HoopsShootScreen';
import { BaseballBatScreen } from '../screens/BaseballBatScreen';
import { CricketPlayScreen } from '../screens/CricketPlayScreen';
import { RouletteScreen } from '../screens/RouletteScreen';
import { SlotsScreen } from '../screens/SlotsScreen';
import { LongShotScreen } from '../screens/LongShotScreen';
import { BullseyeScreen } from '../screens/BullseyeScreen';
import { ChessScreen } from '../screens/ChessScreen';
import { HorseShootScreen } from '../screens/HorseShootScreen';
import { DerbyBatScreen } from '../screens/DerbyBatScreen';
import { ShootoutKickScreen } from '../screens/ShootoutKickScreen';
import { FootballScreen } from '../screens/FootballScreen';
import { LanesScreen } from '../screens/LanesScreen';
import { RampRollScreen } from '../screens/RampRollScreen';
import { PuttPuttScreen } from '../screens/PuttPuttScreen';
import { PinballScreen } from '../screens/PinballScreen';
import { HoundRangeScreen } from '../screens/HoundRangeScreen';
import { SponsorReportScreen } from '../screens/SponsorReportScreen';
import { YourPrizesScreen } from '../screens/YourPrizesScreen';
import { SponsorFinanceScreen } from '../screens/SponsorFinanceScreen';
import { BreakawayScreen } from '../screens/BreakawayScreen';
import { NetsScreen } from '../screens/NetsScreen';
import { ThreePtScreen } from '../screens/ThreePtScreen';
import { DunkScreen } from '../screens/DunkScreen';
import { CrapsScreen } from '../screens/CrapsScreen';
import { BoutRingScreen } from '../screens/BoutRingScreen';
import { GlobalInviteScreen } from '../screens/GlobalInviteScreen';
import { useChallengeCodeLinks } from '../challenges/codeLinks';
import { ConnectScreen } from '../screens/ConnectScreen';
import { MetricsScreen } from '../screens/MetricsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { GoalsScreen } from '../screens/GoalsScreen';
import { StackPage } from '../components/StackPage';
import { WelcomeScreen } from '../screens/auth/WelcomeScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { SignUpScreen } from '../screens/auth/SignUpScreen';
import { useAuth } from '../auth/AuthContext';
import { PushAskHost } from '../components/PushAskHost';
import { useHealthProvider } from '../health/HealthContext';
import { useNotificationTaps } from '../notifications/notificationTaps';
import { SetupWizardScreen } from '../onboarding/SetupWizardScreen';
import { CONNECT_PROMPT_SEEN_KEY, getWelcome } from '../onboarding/welcomeApi';
import { loadDistanceUnit } from '../units/distance';
import { openOverToday } from './openOverToday';
import { redeemPending } from '../rivalries/rivalriesApi';
import { redeemInvite, type UsedInvite } from '../invites/pendingInvite';
import { holdForInvite } from '../home/dailySlot';
import { useRivalryLinks } from '../rivalries/rivalryLinks';
import { RivalryScreen } from '../rivalries/RivalryScreen';
import { RivalryCreateScreen } from '../rivalries/RivalryCreateScreen';
import { TeamCodeScreen } from '../rivalries/TeamCodeScreen';
import { IdeasScreen } from '../ideas/IdeasScreen';
import { PairStreaksScreen } from '../pairs/PairStreaksScreen';
import { LeagueScreen } from '../leagues/LeagueScreen';
import { openDm } from '../together/socialApi';

const Stack = createNativeStackNavigator<RootStackParamList>();
// A separate, untyped single-screen navigator just for the connect-gate
// branch below — ConnectScreen uses useFocusEffect (see its own comment:
// it re-checks health auth status every time it's focused, not just on
// mount), which throws "Couldn't find a navigation object" without a
// real NavigationContainer/navigator ancestor. That branch renders
// ConnectScreen directly, deliberately outside the main Stack.Navigator
// below (see its own comment), so it needs its own minimal one instead
// of borrowing that one — this was a real, always-reproducing crash the
// moment connectGate ever actually reached 'show', just never hit
// before now: this was the previously-fixed connectGate hang keeping it
// permanently stuck on 'checking', so this branch never mounted at all.
const ConnectGateStack = createNativeStackNavigator();

// Once someone's dealt with this (connected, or tapped "Skip for now"),
// it never interrupts a launch again — from then on it's You → Health
// data, there to revisit whenever. Device-scoped rather than
// per-account on purpose: whether this phone's HealthKit/Health Connect
// access is granted is an OS-level fact, not something a second Hound
// account signing in on the same device needs asked again. The key
// (CONNECT_PROMPT_SEEN_KEY) lives in welcomeApi.ts, since the setup
// wizard's health step sets it too.
//
// The setup wizard (0109_welcome_wizard.sql) comes first when the
// server says this account should see it; it has its own health step,
// so the prompt above doesn't show then. Once an account is past it,
// that's remembered on the phone so later launches don't ask again.
const welcomeDoneKey = (userId: string) => `hound:welcome-done:${userId}`;

// 'checking': the AsyncStorage read + health.getAuthorizationStatus() call
// below haven't resolved yet — rendered the same as `initializing`, so a
// fresh sign-in never flashes Main before this decides. 'show': neither
// seen before nor already authorized — this is what makes ConnectScreen
// appear right after a first login instead of relying on someone finding
// it in the nav. 'hide': already seen, or health access already granted
// (e.g. restored from a previous session) — go straight to Main.
type ConnectGate = 'checking' | 'show' | 'hide';

export function RootNavigator() {
  const { status, initializing, user } = useAuth();
  const health = useHealthProvider();
  const { colors } = useTheme();
  const [connectGate, setConnectGate] = useState<ConnectGate>('checking');
  const [showSetup, setShowSetup] = useState(false);
  // Rivalries (0411): the team a code or an invite link just put you on.
  // With the welcome wizard still to do, it takes the fast lane to it;
  // otherwise the team's page opens over Today.
  const [teamLane, setTeamLane] = useState<string | null>(null);
  const [openRivalry, setOpenRivalry] = useState<string | null>(null);
  // An invite pasted or tapped before signing in (0484): used as they
  // sign in. With the welcome still to do it's the same fast lane as a
  // team (Health and a username, then the game, the club or Today);
  // otherwise it opens over Today.
  const [inviteLane, setInviteLane] = useState<UsedInvite | null>(null);
  const [openInvite, setOpenInvite] = useState<UsedInvite | null>(null);
  // Lets a tapped push open a screen (src/notifications/notificationTaps.ts).
  // Only the main, signed-in container below carries the ref.
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const [navReady, setNavReady] = useState(false);
  useNotificationTaps(navigationRef, status === 'signedIn' && connectGate === 'hide', navReady);
  useChallengeCodeLinks(navigationRef, status === 'signedIn' && connectGate === 'hide', navReady, status === 'signedOut');
  useRivalryLinks(navigationRef, status === 'signedIn' && connectGate !== 'hide' ? 'waiting' : status, navReady);
  useEffect(() => {
    if (!openRivalry || status !== 'signedIn' || connectGate !== 'hide' || !navReady || !navigationRef.isReady()) return;
    openOverToday(navigationRef, 'Rivalry', { rivalryId: openRivalry });
    setOpenRivalry(null);
  }, [openRivalry, status, connectGate, navReady, navigationRef]);
  useEffect(() => {
    if (!openInvite || status !== 'signedIn' || connectGate !== 'hide' || !navReady || !navigationRef.isReady()) return;
    if (openInvite.id && openInvite.kind === 'global') openOverToday(navigationRef, 'GlobalInvite', { challengeId: openInvite.id });
    else if (openInvite.id && openInvite.kind === 'challenge') openOverToday(navigationRef, 'ChallengeDetail', { challengeId: openInvite.id });
    else if (openInvite.id && openInvite.kind === 'club') openOverToday(navigationRef, 'Club', { clubId: openInvite.id });
    else if (openInvite.kind === 'friend') inviteDoneAlert(openInvite);
    setOpenInvite(null);
  }, [openInvite, status, connectGate, navReady, navigationRef]);
  // Time in Hound (0310): each visit, split by tab and screen.
  useTimeInApp(status === 'signedIn' ? user?.id : null);
  // Kilometres or miles (0351), ready before anything shows a distance.
  useEffect(() => {
    loadDistanceUnit().catch(() => {});
  }, []);

  useEffect(() => {
    if (status !== 'signedIn') {
      // Reset so a sign-out followed by a different sign-in re-checks
      // fresh, rather than reusing whichever gate the previous session
      // last landed on.
      setConnectGate('checking');
      setShowSetup(false);
      setTeamLane(null);
      setInviteLane(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const userId = user?.id ?? null;
      const [seen, authStatus, welcomeDone] = await Promise.all([
        AsyncStorage.getItem(CONNECT_PROMPT_SEEN_KEY),
        health.getAuthorizationStatus(),
        userId ? AsyncStorage.getItem(welcomeDoneKey(userId)).catch(() => null) : 'true',
      ]);
      const welcome = welcomeDone === 'true' ? null : await getWelcome();
      // A team code typed before signing in, or the invite link that signed
      // them in: used now.
      const lane = await redeemPending().catch(() => null);
      const invite = await redeemInvite(!!welcome?.show && !lane?.rivalryId).catch(() => null);
      if (cancelled) return;
      if (invite && !invite.error) holdForInvite();
      if (invite?.error) Alert.alert('Couldn’t use the invite', invite.error);
      else if (invite && !lane?.rivalryId) {
        if (welcome?.show) setInviteLane(invite);
        else setOpenInvite(invite);
      }
      if (lane?.error) Alert.alert('Couldn’t join the team', lane.error);
      if (lane?.rivalryId) {
        if (welcome?.show) setTeamLane(lane.rivalryId);
        else setOpenRivalry(lane.rivalryId);
      }
      if (userId && welcome && !welcome.show) AsyncStorage.setItem(welcomeDoneKey(userId), 'true').catch(() => {});
      if (welcome?.show) {
        setShowSetup(true);
        setConnectGate('hide');
        return;
      }
      setConnectGate(seen !== 'true' && authStatus !== 'authorized' ? 'show' : 'hide');
    })().catch(() => {
      // health.getAuthorizationStatus() is now guarded not to throw on
      // both platforms (see iosProvider.ts/androidProvider.ts), but this
      // stays as a second line of defense: an unhandled rejection here
      // used to leave connectGate stuck on 'checking' forever — a
      // permanent spinner that looked like a blank screen and
      // reproduced on every relaunch. Falling back to 'hide' means the
      // worst case is skipping the connect prompt once, not being
      // locked out of the app.
      if (!cancelled) setConnectGate('hide');
    });
    return () => {
      cancelled = true;
    };
  }, [status, health, user?.id]);

  const dismissConnectPrompt = useCallback(() => {
    setConnectGate('hide');
    AsyncStorage.setItem(CONNECT_PROMPT_SEEN_KEY, 'true').catch(() => {
      // Best-effort — this session still moves on to Main either way,
      // it just might ask again next launch if this write never lands.
    });
  }, []);

  const navTheme = useMemo(
    () => ({
      ...DefaultTheme,
      colors: {
        ...DefaultTheme.colors,
        background: colors.bg,
        card: colors.bg,
        text: colors.text,
        border: colors.divider,
        primary: colors.accent,
      },
    }),
    [colors],
  );

  // Only non-instant when Supabase is configured (mock auth never
  // persists a session, so there's nothing to wait on) — restoring a
  // session from AsyncStorage is fast but still async, and briefly
  // showing Welcome before swapping to Main would be worse than a beat of
  // blank screen.
  if (initializing || (status === 'signedIn' && connectGate === 'checking')) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <LoadingView />
      </View>
    );
  }

  // Deliberately outside the Stack.Navigator below — a plain full-screen
  // gate, the same way the spinner above is, rather than a Stack.Screen
  // this would have to navigate to (and briefly show Main's own first
  // screen behind before redirecting). onDone is the one thing that
  // marks CONNECT_PROMPT_SEEN_KEY, so tapping "Skip for now" counts as
  // "dealt with" exactly the same as actually connecting — either way
  // this never interrupts a launch again.
  if (status === 'signedIn' && connectGate === 'show') {
    return (
      <NavigationContainer theme={navTheme}>
        <ConnectGateStack.Navigator screenOptions={{ headerShown: false }}>
          <ConnectGateStack.Screen name="ConnectGate">
            {() => (
              <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
                <ConnectScreen onDone={dismissConnectPrompt} />
              </SafeAreaView>
            )}
          </ConnectGateStack.Screen>
        </ConnectGateStack.Navigator>
      </NavigationContainer>
    );
  }

  return (
    <NavigationContainer
      theme={navTheme}
      ref={navigationRef}
      onReady={() => {
        setNavReady(true);
        noteRoute(navigationRef.getCurrentRoute()?.name);
        frameForRoute(navigationRef.getCurrentRoute()?.name);
      }}
      onStateChange={() => {
        noteRoute(navigationRef.getCurrentRoute()?.name);
        // On a computer, Admin and a few screens widen the web frame (wideFrame.ts).
        frameForRoute(navigationRef.getCurrentRoute()?.name);
      }}
    >
      <Stack.Navigator
        screenOptions={{ headerShown: false }}
        initialRouteName={status === 'signedOut' ? 'Welcome' : showSetup ? 'Setup' : 'Main'}
      >
        {status === 'signedOut' ? (
          // Rendering a completely different set of Stack.Screen children
          // swaps the navigator's whole state — the standard React
          // Navigation auth-flow pattern. Signing in immediately replaces
          // this group with the Main one below; there's no back button
          // into Welcome/Login/SignUp afterwards.
          <Stack.Group>
            <Stack.Screen name="Welcome">
              {({ navigation }) => (
                <WelcomeScreen
                  onTeamCode={() => navigation.navigate('TeamCode')}
                  onContinueWithEmail={() => navigation.navigate('Login')}
                  onCreateAccount={() => navigation.navigate('SignUp')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Login" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <LoginScreen onBack={() => navigation.goBack()} onCreateAccount={() => navigation.navigate('SignUp')} />
              )}
            </Stack.Screen>
            <Stack.Screen name="SignUp" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <SignUpScreen onBack={() => navigation.goBack()} onLogIn={() => navigation.navigate('Login')} />
              )}
            </Stack.Screen>
            <Stack.Screen name="TeamCode" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <TeamCodeScreen
                  code={route.params?.code}
                  signedIn={false}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Welcome'))}
                  onJoined={() => {}}
                />
              )}
            </Stack.Screen>
          </Stack.Group>
        ) : (
          <Stack.Group>
            <Stack.Screen name="Main" component={MainScreen} />
            <Stack.Screen name="Create" options={{ animation: 'slide_from_bottom' }}>
              {({ navigation, route }) => (
                <CreateScreen
                  rematch={route.params?.rematch}
                  global={route.params?.global}
                  again={route.params?.again}
                  inviteUserIds={route.params?.inviteUserIds}
                  clubId={route.params?.clubId}
                  // Clubs → Community challenges → Publish your own.
                  startCommunity={route.params?.community}
                  // Always lands on the Challenges tab, regardless of
                  // whether Create was opened from Home or Challenges —
                  // same "land somewhere fixed and meaningful" reasoning
                  // as Hunt's and ChallengeDetail's onBack below, rather
                  // than goBack() popping to wherever the wizard happened
                  // to be opened from. Matches onFinish below, so
                  // cancelling and finishing the wizard land in the same
                  // place.
                  // A global challenge is published from Admin, so it
                  // returns there instead.
                  kind={route.params?.kind}
                  // Games → Start: the game's picked, so it opens on Set the rules.
                  startAtRules={route.params?.startAtRules}
                  startPinballDuel={route.params?.pinballDuel}
                  onOpenChallenge={(challengeId) => navigation.replace('ChallengeDetail', { challengeId })}
                  onCancel={() =>
                    route.params?.global || route.params?.fromSetup || route.params?.clubId
                      ? navigation.goBack()
                      : navigation.popTo('Main', { tab: 'games' })
                  }
                  // Used to always go to the static Hunt screen, regardless
                  // of what kind of challenge (or name) was actually
                  // created — every real challenge landed on the same
                  // hardcoded "Marcus is chasing you" content with no
                  // connection to what the user just made. Back to the
                  // Challenges tab instead, where ChallengesScreen's real
                  // read (src/challenges/present.ts) shows the actual new
                  // challenge.
                  onFinish={() =>
                    route.params?.global || route.params?.fromSetup
                      ? navigation.goBack()
                      : navigation.popTo('Main', { tab: 'games' })
                  }
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="ChallengeDetail" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <ChallengeDetailScreen
                  challengeId={route.params.challengeId}
                  initialTab={route.params.tab}
                  onRematch={(rematch) => navigation.navigate('Create', { rematch })}
                  // Back goes where you came from (Today, a club, a game...); only with
                  // nothing underneath does it fall back to the Challenges tab.
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'games' }))}
                  onGoHome={() => navigation.popTo('Main', { tab: 'home' })}
                  onPlayGolf={() => navigation.navigate('GolfPlay', { challengeId: route.params.challengeId })}
                  onShootHoops={() => navigation.navigate('HoopsShoot', { challengeId: route.params.challengeId })}
                  onBatBaseball={() => navigation.navigate('BaseballBat', { challengeId: route.params.challengeId })}
                  onPlayCricket={() => navigation.navigate('CricketPlay', { challengeId: route.params.challengeId })}
                  onSpinRoulette={() => navigation.navigate('Roulette', { challengeId: route.params.challengeId })}
                  onPlaySlots={() => navigation.navigate('Slots', { challengeId: route.params.challengeId })}
                  onPlayLongShot={() => navigation.navigate('LongShot', { challengeId: route.params.challengeId })}
                  onPlayBullseye={() => navigation.navigate('Bullseye', { challengeId: route.params.challengeId })}
                  onOpenPrizes={() => navigation.navigate('Kennel', { tab: 'prizes' })}
                  onPlayChess={(mode) => navigation.navigate('Chess', { challengeId: route.params.challengeId, mode })}
                  onShootHorse={(replay) => navigation.navigate('HorseShoot', { challengeId: route.params.challengeId, replay })}
                  onBatDerby={() => navigation.navigate('DerbyBat', { challengeId: route.params.challengeId })}
                  onKickShootout={() => navigation.navigate('ShootoutKick', { challengeId: route.params.challengeId })}
                  onPlayFootball={() => navigation.navigate('Football', { challengeId: route.params.challengeId })}
                  onPlayLanes={() => navigation.navigate('Lanes', { challengeId: route.params.challengeId })}
                  onPlayRamp={() => navigation.navigate('RampRoll', { challengeId: route.params.challengeId })}
                  onPlayPutt={() => navigation.navigate('PuttPutt', { challengeId: route.params.challengeId })}
                  onPlayPinball={() => navigation.navigate('Pinball', { challengeId: route.params.challengeId })}
                  onPlayRange={() => navigation.navigate('HoundRange', { challengeId: route.params.challengeId })}
                  onPlayBreakaway={() => navigation.navigate('Breakaway', { challengeId: route.params.challengeId })}
                  onPlayNets={() => navigation.navigate('Nets', { challengeId: route.params.challengeId })}
                  onPlayThreePt={() => navigation.navigate('ThreePt', { challengeId: route.params.challengeId })}
                  onPlayDunk={() => navigation.navigate('Dunk', { challengeId: route.params.challengeId })}
                  onPlayCraps={() => navigation.navigate('Craps', { challengeId: route.params.challengeId })}
                  onOpenClub={(clubId) => navigation.navigate('Club', { clubId })}
                  onRunClubGame={(clubId, kind, name, days) => navigation.navigate('ClubGameStart', { clubId, kind, name, days })}
                  onBoutRing={(mode, kind) => navigation.navigate('BoutRing', { challengeId: route.params.challengeId, mode, kind })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="FriendDetail" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <FriendDetailScreen
                  friendshipId={route.params.friendshipId}
                  friendUserId={route.params.friendUserId}
                  friendName={route.params.friendName}
                  friendInitials={route.params.friendInitials}
                  friendFrameId={route.params.friendFrameId}
                  friendBackgroundId={route.params.friendBackgroundId}
                  friendIconId={route.params.friendIconId}
                  // Back to wherever it was opened from (Friends, or the dog
                  // park in the Kennel); Friends when there's nothing behind.
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'friends' }))}
                  onChallenge={() => navigation.navigate('Create', { inviteUserIds: [route.params.friendUserId] })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Locker" options={{ animation: 'slide_from_right' }}>
              {/* Opened from the You tab — goBack() returns there. */}
              {({ navigation }) => (
                <LockerScreen onBack={() => navigation.goBack()} onOpenGames={() => navigation.navigate('Create', {})} />
              )}
            </Stack.Screen>
            <Stack.Screen name="FetchTrail" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {({ navigation, route }) => (
                <FetchTrailScreen
                  ghostRun={route.params?.ghost}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onOpenShop={() => navigation.navigate('TrailShop')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="BonePile" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {({ navigation, route }) => (
                <BonePileScreen
                  askId={route.params?.ask}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="YearRecap" options={{ animation: 'fade', gestureEnabled: false }}>
              {({ navigation, route }) => (
                <YearRecapScreen
                  from={route.params?.from ?? 'card'}
                  onClose={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="PupUp" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {({ navigation }) => (
                <PupUpScreen onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))} />
              )}
            </Stack.Screen>
            <Stack.Screen name="DailySniff" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {({ navigation, route }) => (
                <DailySniffScreen
                  from={route.params?.from ?? 'other'}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="TrailShop" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => <TrailShopScreen onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('FetchTrail'))} />}
            </Stack.Screen>
            <Stack.Screen name="Kennel" options={{ animation: 'slide_from_right' }}>
              {/* Opened from Today or the You tab — goBack() returns there. */}
              {({ navigation, route }) => (
                <KennelScreen
                  initialTab={route.params?.tab}
                  onBack={() => navigation.goBack()}
                  onOpenLocker={() => navigation.navigate('Locker')}
                  onOpenFetchTrail={() => navigation.navigate('FetchTrail')}
                  onOpenBonePile={() => navigation.navigate('BonePile')}
                  onOpenPupUp={() => navigation.navigate('PupUp')}
                  onOpenFriend={(h) =>
                    navigation.navigate('FriendDetail', {
                      friendshipId: h.friendshipId,
                      friendUserId: h.userId,
                      friendName: h.owner,
                      friendInitials: h.owner
                        .split(/\s+/)
                        .map((w) => w[0] ?? '')
                        .join('')
                        .slice(0, 2)
                        .toUpperCase(),
                      friendFrameId: h.frameId,
                      friendBackgroundId: h.backgroundId,
                      friendIconId: h.iconId,
                    })
                  }
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Journey" options={{ animation: 'slide_from_right' }}>
              {/* Opened from the You tab — goBack() returns there. */}
              {({ navigation }) => (
                <JourneyScreen onBack={() => navigation.goBack()} onPick={() => navigation.navigate('JourneyPicker')} />
              )}
            </Stack.Screen>
            <Stack.Screen name="JourneyPicker" options={{ animation: 'slide_from_right' }}>
              {/* From the You tab or a Journey; once started, the new
                  Journey takes the picker's place. */}
              {({ navigation }) => (
                <JourneyPickerScreen onBack={() => navigation.goBack()} onStarted={() => navigation.replace('Journey')} />
              )}
            </Stack.Screen>
            <Stack.Screen name="Admin" options={{ animation: 'slide_from_right' }}>
              {/* Reached from TopNav's own admin icon, visible on every
                  tab — goBack() naturally returns to whichever tab that
                  was, unlike Hunt/Create above, which deliberately land
                  on one fixed tab since they can be opened from several
                  different starting points. */}
              {({ navigation }) => (
                <AdminScreen
                  onBack={() => navigation.goBack()}
                  onNewGlobalChallenge={() => navigation.navigate('Create', { global: true })}
                  onOpenOrgs={() => navigation.navigate('OrgManagement')}
                  onOpenGLCheck={() => navigation.navigate('GLCheck')}
                  onOpenCameraCheck={() => navigation.navigate('CameraCheck')}
                  onOpenUser={(u, pill) =>
                    navigation.navigate('AdminUserDetail', {
                      pill,
                      userId: u.id,
                      name: u.name,
                      initials: u.initials,
                      frameId: u.frameId,
                      backgroundId: u.backgroundId,
                      iconId: u.iconId,
                      email: u.email,
                      lastActiveAt: u.lastActiveAt,
                      createdAt: u.createdAt,
                    })
                  }
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="AdminUserDetail" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <AdminUserDetailScreen
                  userId={route.params.userId}
                  name={route.params.name}
                  initials={route.params.initials}
                  frameId={route.params.frameId}
                  backgroundId={route.params.backgroundId}
                  iconId={route.params.iconId}
                  email={route.params.email}
                  lastActiveAt={route.params.lastActiveAt}
                  createdAt={route.params.createdAt}
                  pill={route.params.pill}
                  onBack={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="OrgManagement" options={{ animation: 'slide_from_right' }}>
              {/* Reached from TopNav's own org icon — only for a platform
                  admin, who picks which org to manage from here. An
                  org's own (non-platform-admin) admin skips this screen
                  entirely: TopNav sends them straight to OrgDetail below
                  for their one org instead. */}
              {({ navigation }) => (
                <OrgManagementScreen
                  onBack={() => navigation.goBack()}
                  onOpenOrg={(organizationId) => navigation.navigate('OrgDetail', { organizationId })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="OrgDetail" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <OrgDetailScreen organizationId={route.params.organizationId} onBack={() => navigation.goBack()} />
              )}
            </Stack.Screen>
            <Stack.Screen name="Help" options={{ animation: 'slide_from_right' }}>
              {/* Opened from the You tab — goBack() returns there. */}
              {({ navigation }) => <HelpScreen onBack={() => navigation.goBack()} />}
            </Stack.Screen>
            {/* Stats & records, Settings and Health data used to be tabs (or
                behind your name in the top bar); now they open from You,
                and goBack() returns there. */}
            <Stack.Screen name="Stats" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <StackPage onBack={() => navigation.goBack()}>
                  <MetricsScreen />
                </StackPage>
              )}
            </Stack.Screen>
            {/* Opened from the You tab and from Today's goals card, so the
                back button just says Back. */}
            <Stack.Screen name="Goals" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <StackPage backLabel="Back" onBack={() => navigation.goBack()}>
                  <GoalsScreen />
                </StackPage>
              )}
            </Stack.Screen>
            {/* Settings is a list; each row pushes its page as another
                Settings screen, so Back returns to the list. A page opened
                straight from elsewhere (Customize Today's "What you use
                Hound for") goes Back to where it came from. */}
            <Stack.Screen name="Settings" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <StackPage
                  backLabel={route.params?.fromList ? 'Settings' : 'Back'}
                  onBack={() => navigation.goBack()}
                >
                  <SettingsScreen
                    key={route.params?.page ?? 'list'}
                    page={route.params?.page}
                    onOpen={(page) => navigation.push('Settings', { page, fromList: true })}
                    onOpenLocker={() => navigation.navigate('Locker')}
                  />
                </StackPage>
              )}
            </Stack.Screen>
            <Stack.Screen name="HealthData" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <StackPage onBack={() => navigation.goBack()}>
                  <ConnectScreen
                    onDone={() => navigation.goBack()}
                    onLog={() => navigation.navigate('Move', { log: true })}
                    title="Health data"
                    doneLabel="Done"
                  />
                </StackPage>
              )}
            </Stack.Screen>
            <Stack.Screen
              name="Setup"
              options={{ animation: 'slide_from_right', gestureEnabled: false }}
              initialParams={
                teamLane
                  ? { rivalryId: teamLane }
                  : inviteLane
                    ? { invite: { kind: inviteLane.kind, id: inviteLane.id, name: inviteLane.name } }
                    : undefined
              }
            >
              {({ navigation, route }) => (
                <SetupWizardScreen
                  resume={route.params?.resume}
                  rivalryId={route.params?.rivalryId}
                  invite={route.params?.invite}
                  onOpenGoals={() => navigation.navigate('Goals')}
                  onCreateChallenge={(kind) => navigation.navigate('Create', { kind, fromSetup: true })}
                  onFinish={(joined) => {
                    markFreshStart(user?.id);
                    if (user?.id) AsyncStorage.setItem(welcomeDoneKey(user.id), 'true').catch(() => {});
                    const rid = joined ?? route.params?.rivalryId;
                    const inv = route.params?.invite;
                    navigation.reset(
                      rid
                        ? { index: 1, routes: [{ name: 'Main' }, { name: 'Rivalry', params: { rivalryId: rid } }] }
                        : inv?.id && inv.kind === 'global'
                          ? { index: 1, routes: [{ name: 'Main' }, { name: 'GlobalInvite', params: { challengeId: inv.id } }] }
                          : inv?.id && inv.kind === 'challenge'
                          ? { index: 1, routes: [{ name: 'Main' }, { name: 'ChallengeDetail', params: { challengeId: inv.id } }] }
                          : inv?.id && inv.kind === 'club'
                            ? { index: 1, routes: [{ name: 'Main' }, { name: 'Club', params: { clubId: inv.id } }] }
                            : { index: 0, routes: [{ name: 'Main' }] },
                    );
                    if (inv?.kind === 'friend') inviteDoneAlert(inv);
                  }}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="JoinCode" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <JoinCodeScreen
                  code={route.params.code}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'games' }))}
                  onJoined={(challengeId) => navigation.replace('ChallengeDetail', { challengeId })}
                  onJoinedClub={(clubId) => navigation.replace('Club', { clubId })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Club" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <ClubScreen
                  clubId={route.params.clubId}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'clubs' }))}
                  onOpenChallenge={(challengeId) => navigation.navigate('ChallengeDetail', { challengeId })}
                  onPostChallenge={() => navigation.navigate('Create', { clubId: route.params.clubId })}
                  onEdit={() => navigation.navigate('StartClub', { clubId: route.params.clubId })}
                  onStartPackFun={() => navigation.navigate('PackFunStart', { clubId: route.params.clubId })}
                  onOpenPackFun={(packId) => navigation.navigate('PackFun', { packId })}
                  onOpenFasting={() => navigation.navigate('Fasting')}
                  // A picked game with options of its own (Golf, Putt-Putt ...) opens
                  // its wizard at Set the rules, the club set; a quick one starts here.
                  onStartGame={(kind) =>
                    kind && !CLUB_QUICK_KINDS.includes(kind)
                      ? navigation.navigate('Create', { clubId: route.params.clubId, kind, startAtRules: true })
                      : navigation.navigate('ClubGameStart', { clubId: route.params.clubId, kind })
                  }
                  onStartPlan={(clubName, distance) => navigation.navigate('TrainSetup', { clubId: route.params.clubId, clubName, distance: distance ?? undefined })}
                  onStartRivalry={() => navigation.navigate('RivalryCreate', { clubId: route.params.clubId })}
                  onOpenPlan={() => navigation.navigate('Train')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="ClubGameStart" options={{ animation: 'slide_from_bottom' }}>
              {/* Clubs for games (0386): from a club's page or a club game's Run it again. */}
              {({ navigation, route }) => (
                <ClubGameStartScreen
                  clubId={route.params.clubId}
                  kind={route.params.kind}
                  name={route.params.name}
                  days={route.params.days}
                  onBack={() => navigation.goBack()}
                  onStarted={(challengeId) => navigation.replace('ChallengeDetail', { challengeId })}
                  onCreate={(kind) => navigation.replace('Create', { clubId: route.params.clubId, kind, startAtRules: true })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="PackFunHub" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <PackFunHubScreen
                  onBack={() => navigation.goBack()}
                  onOpen={(packId) => navigation.navigate('PackFun', { packId })}
                  onStart={() => navigation.navigate('PackFunStart')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="PackFunStart" options={{ animation: 'slide_from_bottom' }}>
              {({ navigation, route }) => (
                <PackFunStartScreen
                  clubId={route.params?.clubId}
                  onBack={() => navigation.goBack()}
                  onStarted={(packId) => navigation.replace('PackFun', { packId })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="PackFun" options={{ animation: 'slide_from_right' }}>
              {/* From the list, a push, or right after starting one. */}
              {({ navigation, route }) => (
                <PackFunScreen
                  key={route.params.packId}
                  packId={route.params.packId}
                  myId={user?.id ?? ''}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('PackFunHub'))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="GLCheck" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => {
                // Only on a build with expo-gl (HAS_3D): a lazy require, so
                // 1.2.0 never loads it.
                if (!HAS_3D) return null;
                // eslint-disable-next-line @typescript-eslint/no-var-requires
                const { GLCheckScreen } = require('../three/GLCheckScreen') as typeof import('../three/GLCheckScreen');
                return <GLCheckScreen onBack={() => navigation.goBack()} />;
              }}
            </Stack.Screen>
            <Stack.Screen name="CameraCheck" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => {
                if (!HAS_POSE) return null;
                // eslint-disable-next-line @typescript-eslint/no-var-requires
                const { CameraCheckScreen } = require('../reps/CameraCheckScreen') as typeof import('../reps/CameraCheckScreen');
                return <CameraCheckScreen onBack={() => navigation.goBack()} />;
              }}
            </Stack.Screen>
            <Stack.Screen name="Record" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {({ navigation }) => (
                <RecordScreen
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onCoolDown={(routineId) => navigation.replace('MoveRoutine', { routineId })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="FriendsList" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => <FriendsListScreen onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'friends' }))} />}
            </Stack.Screen>
            <Stack.Screen name="SocialRecording" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <SocialRecordingScreen
                  sessionId={route.params.sessionId}
                  focusComment={!!route.params.comment}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'friends' }))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Chats" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <ChatsScreen
                  startNew={!!route.params?.newChat}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'friends' }))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Chat" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <ChatScreen
                  chatId={route.params.chatId}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Chats'))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Ideas" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <IdeasScreen
                  suggest={route.params?.suggest}
                  topic={route.params?.topic}
                  game={route.params?.game}
                  ideaId={route.params?.ideaId}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="PairStreaks" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <PairStreaksScreen
                  friendId={route.params?.friendId}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onRecord={() => navigation.navigate('Record')}
                  onChat={(friendId) => {
                    openDm(friendId)
                      .then((chatId) => navigation.navigate('Chat', { chatId }))
                      .catch(() => {});
                  }}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="League" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <LeagueScreen
                  from={route.params?.from}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onRecord={() => navigation.navigate('Record')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Recordings" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <RecordingsScreen
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Move'))}
                  onRecord={() => navigation.navigate('Record')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Rivalry" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <RivalryScreen
                  rivalryId={route.params.rivalryId}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onRecord={() => navigation.navigate('Record')}
                  onOpenClub={(clubId) => navigation.navigate('Club', { clubId })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="RivalryCreate" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <RivalryCreateScreen
                  clubId={route.params?.clubId}
                  onBack={() => navigation.goBack()}
                  onCreated={(rivalryId) => navigation.replace('Rivalry', { rivalryId })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="TeamCode" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <TeamCodeScreen
                  code={route.params?.code}
                  signedIn
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onJoined={(rivalryId) => navigation.replace('Rivalry', { rivalryId })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Train" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <TrainPlanScreen
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onSetup={() => navigation.navigate('TrainSetup')}
                  onRecord={() => navigation.navigate('Record')}
                  onOpenClub={(clubId) => navigation.navigate('Club', { clubId })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="TrainSetup" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <TrainSetupScreen
                  clubId={route.params?.clubId ?? null}
                  clubName={route.params?.clubName ?? null}
                  presetDistance={route.params?.distance ?? null}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onStarted={() => navigation.replace('Train')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="MoveRank" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <MoveRankScreen
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onLeague={() => navigation.navigate('League', { from: 'rank' })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Reps" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {({ navigation }) => <RepsScreen onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))} />}
            </Stack.Screen>
            <Stack.Screen name="Breathless" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <BreathlessScreen onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))} />
              )}
            </Stack.Screen>
            <Stack.Screen name="Fasting" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <FastingScreen
                  openLadder={!!route.params?.ladder}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onOpenPack={(packId) => navigation.navigate('FastingPack', { packId })}
                  onOpenClub={(clubId) => navigation.navigate('Club', { clubId })}
                  onPlayGame={(fastId, slot) => navigation.navigate('FastingGame', { fastId, slot })}
                  onOpenGamesBoard={() => navigation.navigate('FastingBoard')}
                  onBreathe={() => navigation.navigate('BreatheSession', { track: 'calm', level: 1, place: 'fast' })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="FastingGame" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* A phase game (0269), from the strip under the dial. */}
              {({ navigation, route }) => (
                <FastingGameScreen
                  key={`${route.params.fastId}-${route.params.slot}`}
                  fastId={route.params.fastId}
                  slot={route.params.slot}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Fasting'))}
                  onOpenBoard={() => navigation.replace('FastingBoard')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="FastingBoard" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <FastingBoardScreen onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Fasting'))} />
              )}
            </Stack.Screen>
            <Stack.Screen name="Move" options={{ animation: 'slide_from_right' }}>
              {/* Move points (0270), from the Goals sheet. */}
              {({ navigation, route }) => (
                <MoveScreen
                  openLog={!!route.params?.log}
                  openStretch={!!route.params?.stretch}
                  openStill={!!route.params?.still}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onStartRoutine={(routineId) => navigation.navigate('MoveRoutine', { routineId })}
                  onBreathe={(track) => navigation.navigate('Breathe', { track, place: 'move' })}
                  onBeStill={(sessionId, sport) => navigation.navigate('BeStillSession', { sessionId, sport, place: route.params?.still ? 'ring' : 'move' })}
                  onStartStrength={(templateId) => navigation.navigate('MoveStrength', { templateId })}
                  onSnack={() => navigation.navigate('MoveSnack', { source: 'self' })}
                  onOpenTogether={(packId) => navigation.navigate('MoveTogether', { packId })}
                  onRecord={() => navigation.navigate('Record')}
                  onReps={() => navigation.navigate('Reps')}
                  onPastRecordings={() => navigation.navigate('Recordings')}
                  onTrain={() => navigation.navigate(cachedRaceState()?.plan ? 'Train' : 'TrainSetup')}
                  links={[
                    { key: 'goals', label: 'Goals', Icon: TargetIcon, onPress: () => navigation.navigate('Goals') },
                    { key: 'stats', label: 'Stats', Icon: ChartLineUpIcon, onPress: () => navigation.navigate('Stats') },
                    { key: 'journeys', label: 'Journeys', Icon: CompassIcon, onPress: () => navigation.navigate('Journey') },
                    { key: 'health', label: 'Health data', Icon: HeartbeatIcon, onPress: () => navigation.navigate('HealthData') },
                  ]}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Breathe" options={{ animation: 'slide_from_right' }}>
              {/* Breathe (0469): Calm and Cardio, five levels each. */}
              {({ navigation, route }) => (
                <BreatheScreen
                  initialTrack={route.params?.track}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onStart={(track, level) => navigation.navigate('BreatheSession', { track, level, place: route.params?.place ?? 'list' })}
                  onRecord={() => navigation.navigate('Record')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="BreatheSession" options={{ animation: 'slide_from_bottom', gestureEnabled: false }}>
              {({ navigation, route }) => (
                <BreatheSessionScreen
                  key={`${route.params.track}-${route.params.level}`}
                  track={route.params.track}
                  level={route.params.level}
                  place={route.params.place}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Breathe', { track: route.params.track }))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="BeStillSession" options={{ animation: 'slide_from_bottom', gestureEnabled: false }}>
              {/* Be still (0472): wind down and sleep. */}
              {({ navigation, route }) => (
                <BeStillSessionScreen
                  key={route.params.sessionId}
                  sessionId={route.params.sessionId}
                  sport={route.params.sport ?? null}
                  place={route.params.place}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'move' }))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="MoveRoutine" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {({ navigation, route }) => (
                <MoveRoutineScreen
                  key={`${route.params.routineId}-${route.params.packId ?? ''}`}
                  routineId={route.params.routineId}
                  packId={route.params.packId}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Move'))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="MoveSnack" options={{ animation: 'slide_from_bottom', gestureEnabled: false }}>
              {/* Movement snacks (0275), from a nudge or Move. */}
              {({ navigation, route }) => (
                <MoveSnackScreen
                  source={route.params?.source ?? 'self'}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Move'))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="MoveTogether" options={{ animation: 'slide_from_right' }}>
              {/* Move together (0275): the lobby. */}
              {({ navigation, route }) => (
                <MoveTogetherScreen
                  key={route.params.packId}
                  packId={route.params.packId}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Move'))}
                  onStart={(routineId, packId) => navigation.navigate('MoveRoutine', { routineId, packId })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="MoveStrength" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {({ navigation, route }) => (
                <MoveStrengthScreen
                  key={route.params.templateId}
                  templateId={route.params.templateId}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Move'))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="FastingPack" options={{ animation: 'slide_from_right' }}>
              {({ navigation, route }) => (
                <FastingPackScreen
                  key={route.params.packId}
                  packId={route.params.packId}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Fasting'))}
                  onOpenFasting={() => navigation.navigate('Fasting')}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="GolfPlay" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Golf: your ball on the course, from the challenge's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <GolfPlayScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="HoopsShoot" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Hoops: take your own shots, from the challenge's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <HoopsShootScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="BaseballBat" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Baseball: take your own at-bats, from the challenge's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <BaseballBatScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="CricketPlay" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Cricket: bat and bowl yourself (0234), from the challenge's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <CricketPlayScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="Chess" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Hound Chess (0238): the board, or the puzzle of the day. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <ChessScreen
                  key={`${route.params.challengeId ?? 'puzzle'}:${route.params.mode ?? 'game'}`}
                  challengeId={route.params.challengeId}
                  mode={route.params.mode ?? 'game'}
                  onBack={() =>
                    navigation.canGoBack()
                      ? navigation.goBack()
                      : route.params.challengeId
                        ? navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                        : navigation.popTo('Main', { tab: 'home' })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="Roulette" options={{ animation: 'slide_from_right' }}>
              {/* Hound Roulette's wheel (0236), from the challenge's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <RouletteScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="Slots" options={{ animation: 'slide_from_right' }}>
              {/* Paw Slots' machine (0242), from the challenge's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <SlotsScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="Bullseye" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Bullseye's field (0249), from the challenge's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <BullseyeScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="LongShot" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Long Shot's range (0247), from the challenge's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <LongShotScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="HorseShoot" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* H-O-R-S-E: call your shot and take it, from the challenge's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <HorseShootScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  replayOnOpen={route.params.replay}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="DerbyBat" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* The Home Run Derby: step up to the plate, from the Derby's board. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <DerbyBatScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="ShootoutKick" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* The Hound Shootout: step up to the spot, from the Shootout's board. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <ShootoutKickScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="Football" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Punt, Pass & Kick with Breakaway (0298), from the game's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <FootballScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="Lanes" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Kennel Lanes (0313), from the game's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                  <LanesScreen
                    key={route.params.challengeId}
                    challengeId={route.params.challengeId}
                    onBack={() =>
                      navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                    }
                  />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="SponsorFinance" options={{ animation: 'slide_from_right' }}>
              {/* Every sponsor's money (0371), from Admin. */}
              {({ navigation }) => (
                <SponsorFinanceScreen onBack={() => navigation.goBack()} onOpenSponsor={(id) => navigation.navigate('SponsorReport', { sponsorId: id })} />
              )}
            </Stack.Screen>
            <Stack.Screen name="YourPrizes" options={{ animation: 'slide_from_right' }}>
              {/* Every sponsor prize you've won (0532), from the Hound tab. */}
              {({ navigation }) => <YourPrizesScreen onBack={() => navigation.goBack()} onOpenChallenge={(id) => navigation.navigate('ChallengeDetail', { challengeId: id })} />}
            </Stack.Screen>
            <Stack.Screen name="SponsorReport" options={{ animation: 'slide_from_right' }}>
              {/* A sponsor's report and its PDF (0370), from Admin. */}
              {({ navigation, route }) => <SponsorReportScreen sponsorId={route.params.sponsorId} onBack={() => navigation.goBack()} />}
            </Stack.Screen>
            <Stack.Screen name="HoundRange" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Hound Range (0365), from the game's card: your bay (3D on 1.3.0). */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                  <HoundRangeScreen
                    key={route.params.challengeId}
                    challengeId={route.params.challengeId}
                    onBack={() =>
                      navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                    }
                  />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="RampRoll" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Ramp Roll (0314), from the game's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                  <RampRollScreen
                    key={route.params.challengeId}
                    challengeId={route.params.challengeId}
                    onBack={() =>
                      navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                    }
                    onOpenPrizes={() => navigation.navigate('Kennel', { tab: 'prizes' })}
                  />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="PuttPutt" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Putt-Putt (0331), from the game's card: the course in 3D (1.3.0). */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                  <PuttPuttScreen
                    key={route.params.challengeId}
                    challengeId={route.params.challengeId}
                    onBack={() =>
                      navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                    }
                  />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="Pinball" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Hound Pinball (0353), from the game's card: the table in 3D (1.3.0). */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                  <PinballScreen
                    key={route.params.challengeId}
                    challengeId={route.params.challengeId}
                    onBack={() =>
                      navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                    }
                    onLogActivity={() => navigation.navigate('Move', { log: true })}
                    onSnack={() => navigation.navigate('MoveSnack', { source: 'self' })}
                  />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="Breakaway" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Breakaway (0334), from the game's card: 3D on 1.3.0, 2D before. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                  <BreakawayScreen
                    key={route.params.challengeId}
                    challengeId={route.params.challengeId}
                    onBack={() =>
                      navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                    }
                  />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="Nets" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Cricket Nets (0375), from the game's card or Up next. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                  <NetsScreen
                    key={route.params.challengeId}
                    challengeId={route.params.challengeId}
                    onBack={() =>
                      navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                    }
                  />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="ThreePt" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* The 3-Point Contest (0382), from the game's card or Up next. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                  <ThreePtScreen
                    key={route.params.challengeId}
                    challengeId={route.params.challengeId}
                    onBack={() =>
                      navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                    }
                  />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="Dunk" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Hound Dunk (0384), from the game's card or Up next. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                  <DunkScreen
                    key={route.params.challengeId}
                    challengeId={route.params.challengeId}
                    onBack={() =>
                      navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                    }
                  />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="Craps" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Hound Craps (0417), from the game's card or Up next. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                  <CrapsScreen
                    key={route.params.challengeId}
                    challengeId={route.params.challengeId}
                    onBack={() =>
                      navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                    }
                  />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="BoutRing" options={{ animation: 'slide_from_right', gestureEnabled: false }}>
              {/* Hound Bout: in the ring, from the fight's card. */}
              {({ navigation, route }) => (
                <StepsWordProvider challengeId={route.params.challengeId}>
                <BoutRingScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  initialMode={route.params.mode}
                  kind={route.params.kind}
                  onBack={() =>
                    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ChallengeDetail', { challengeId: route.params.challengeId })
                  }
                />
                </StepsWordProvider>
              )}
            </Stack.Screen>
            <Stack.Screen name="YourClubs" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => <YourClubsScreen onBack={() => navigation.goBack()} onOpenClub={(clubId) => navigation.navigate('Club', { clubId })} />}
            </Stack.Screen>
            <Stack.Screen name="StartClub" options={{ animation: 'slide_from_bottom' }}>
              {({ navigation, route }) => (
                <StartClubScreen
                  clubId={route.params?.clubId}
                  onBack={() => navigation.goBack()}
                  onDone={(clubId) => (route.params?.clubId ? navigation.goBack() : navigation.replace('Club', { clubId }))}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="GlobalInvite" options={{ animation: 'slide_from_right' }}>
              {/* A push from Hound inviting you to a Global challenge (0228). */}
              {({ navigation, route }) => (
                <GlobalInviteScreen
                  key={route.params.challengeId}
                  challengeId={route.params.challengeId}
                  onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Main', { tab: 'home' }))}
                  onOpen={(challengeId) => navigation.replace('ChallengeDetail', { challengeId })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Discover" options={{ animation: 'slide_from_right' }}>
              {({ navigation }) => (
                <DiscoverScreen
                  onBack={() => navigation.goBack()}
                  onOpenChallenge={(challengeId) => navigation.navigate('ChallengeDetail', { challengeId })}
                  onStart={(kind) => navigation.navigate('Create', { kind })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Achievements" options={{ animation: 'slide_from_right' }}>
              {/* Opened from Home's unlock popup or Settings — goBack()
                  returns to whichever it was. */}
              {({ navigation }) => <AchievementsScreen onBack={() => navigation.goBack()} />}
            </Stack.Screen>
          </Stack.Group>
        )}
      </Stack.Navigator>
      {status === 'signedIn' && <PushAskHost />}
    </NavigationContainer>
  );
}

// A friend's invite, used as they signed in: say so, since nothing opens.
function inviteDoneAlert(inv: { name: string | null }) {
  Alert.alert(
    inv.name ? `You and ${inv.name} are friends` : 'You’re friends now',
    'They’re on your Together tab. Invite them to a game from there.',
  );
}
