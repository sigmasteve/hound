import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BellRingingIcon,
  CheckCircleIcon,
  CheckIcon,
  CircleIcon,
  HeartbeatIcon,
  TrophyIcon,
} from 'phosphor-react-native';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ProgressBar } from '../components/ProgressBar';
import { SponsorLine } from '../components/SponsorLine';
import { TextField } from '../components/TextField';
import { useTheme } from '../theme/ThemeContext';
import { EXT_POINT_GOALS, goalMoveTime } from '../challenges/extendedApi';
import { font, radius, withAlpha, type Palette } from '../theme/tokens';
import { useAuth } from '../auth/AuthContext';
import { useHealthProvider } from '../health/HealthContext';
import { FIX_LABEL, LiveHealthCheck } from '../health/LiveHealthCheck';
import { applyFix, type CheckResult } from '../health/liveCheck';
import { useGoals } from '../goals/GoalsContext';
import { MAX_GOALS } from '../goals/goals';
import { canJoin, globalTimingLine, joinDeadlineLine, joinGlobalChallenge, listGlobalChallenges, type GlobalChallenge } from '../challenges/globalChallenges';
import { huntKindName } from '../challenges/present';
import { CHALLENGE_TYPES, type ChallengeKind } from '../data/sampleData';
import { HoundArt } from '../kennel/HoundArt';
import { EAR_OPTIONS, KENNEL_ITEMS, TAN_SWATCH, type HoundEars } from '../kennel/kennelItems';
import { buyKennelItem, equipKennelItem, getKennel, setHoundAvatar, setKennel, setKennelLook, type Kennel } from '../kennel/kennelApi';
import { introAfterSignUp, nameHound, noteHoundIntro } from '../kennel/houndIntro';
import { notifyBonesChanged } from '../bones/bonesChanged';
import { Image } from 'react-native';
import { canAddPhoto, checkPhoto, chooseDogPhoto, pickPhoto, type DogLook } from '../dogPhotos/dogPhotos';
import type { HoundMarkings, HoundTail } from '../kennel/kennelItems';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { claimOnboardingReward, getOnboardingStatus } from './onboardingApi';
import { markAskedForUsername, useUsernameForm, UsernameFields } from '../profiles/UsernameForm';
import { setMyName } from '../profiles/supabaseProfile';
import { askForPush, dismissPushOffer, getPushPermission } from '../notifications/pushPermission';
import { notePushAsk } from '../notifications/pushAsk';
import { UsesPicker, pickedFromUses, usesFromPicked, type UseId } from './UsesStep';
import { saveMyUses } from './myUses';
import { STEPS_GROUP } from './UsesStep';
import { anyRivalryOpen, codePreview, joinWithCode, noteRivalry, normCode, prettyCode, rivalryHex, rivalryState, type CodePreview } from '../rivalries/rivalriesApi';
import { TextInput } from 'react-native';
import { useWater } from '../water/WaterContext';
import { DEFAULT_WATER_GOAL } from '../water/water';
import { DEFAULT_STEPS_GOAL } from '../goals/GoalsContext';
import type { GoalDraft } from '../goals/goals';
import { kindIcon } from '../data/challengeIcons';
import { KIND_INFO } from '../discover/discoverCatalog';
import {
  CONNECT_PROMPT_SEEN_KEY,
  finishWelcome,
  getWelcome,
  getWelcomePicks,
  joinWelcomePicks,
  type HoundUse,
  type WelcomePick,
  type WelcomePicks,
} from './welcomeApi';

// Five pages at most (November 2026: ten was too many). Daily goals and
// adding a friend moved to Today, which asks for each at a better moment
// (GoalSetupCard, Finish setting up). Notifications came back as a page
// (Steve: new people weren't turning them on from Today's PushAskCard
// alone): only while the phone hasn't been asked, after Jump in, so it
// follows joining something. Skipping it leaves Today's card to ask again
// in a few days.
// "What will you use Hound for?" (0272) came after About you: one
// checkbox per part of Hound, each set up as it's ticked.
// Rivalries (0411): someone a team code or a captain's invite brought in
// takes the fast lane (Roster3-4 of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY):
// Health and a username only, then straight to their team; the rest is asked
// later on Today. Someone who signed in with Apple's private email while a
// rivalry is taking people is asked "Joining a team?" ('team'), since a
// captain's invite went to their real address.
type StepId = 'health' | 'about' | 'uses' | 'jump' | 'start' | 'push' | 'hound' | 'team';

// The welcome wizard (0109_welcome_wizard.sql): one thing at a time
// instead of a Today full of setup cards. Right after sign-up, and once
// for anyone who never finished "Get started". From Today's "Finish
// setting up" (resume) it only shows the steps still left.
export function SetupWizardScreen({
  resume = false,
  rivalryId,
  invite,
  onFinish,
}: {
  resume?: boolean;
  // The team a code or an invite put them on: the fast lane.
  rivalryId?: string;
  // An invite pasted or tapped before signing in, already used (0484): the
  // same fast lane, then the game, the club or Today.
  invite?: { kind: 'friend' | 'challenge' | 'club' | 'global'; id: string | null; name: string | null };
  // Unused since daily goals moved to Today; kept so callers needn't change.
  onOpenGoals?: () => void;
  // Unused since Jump in only offers challenges open to everyone.
  onCreateChallenge?: (kind: ChallengeKind) => void;
  // rivalryId: a team joined in the wizard ('team'), to open after.
  onFinish: (rivalryId?: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const { user } = useAuth();
  const [plan, setPlan] = useState<StepId[] | null>(null);
  const [index, setIndex] = useState(0);
  const [uses, setUses] = useState<HoundUse[]>([]);
  // Global challenges still open to join when the wizard opened.
  const [openGlobals, setOpenGlobals] = useState<GlobalChallenge[]>([]);
  // A new account's 3 Globals, ticked (0349); null falls back to Jump in.
  const [picks, setPicks] = useState<WelcomePicks | null>(null);
  // The fast lane's team, for the strip over the steps.
  const [team, setTeam] = useState<{ side: string; rivalry: string; color: string } | null>(null);
  const [joinedTeam, setJoinedTeam] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (invite) {
        const [auth, welcome] = await Promise.all([health.getAuthorizationStatus().catch(() => null), getWelcome()]);
        if (cancelled) return;
        // Steps & workouts and Games with friends: what an invite is for.
        if (!(welcome?.uses ?? []).length) saveMyUses([...STEPS_GROUP, 'friends']).catch(() => {});
        const steps: StepId[] = [];
        if (auth !== 'authorized') steps.push('health');
        if (!user?.username || user?.needsName) steps.push('about');
        setPlan(steps);
        return;
      }
      if (rivalryId) {
        const [auth, welcome, st] = await Promise.all([
          health.getAuthorizationStatus().catch(() => null),
          getWelcome(),
          rivalryState(rivalryId).catch(() => null),
        ]);
        if (cancelled) return;
        const side = st?.sides.find((x) => x.id === st.my_side);
        if (st && side) setTeam({ side: side.name, rivalry: st.name, color: side.color });
        // Steps & workouts and Games with friends: what a team counts on.
        if (!(welcome?.uses ?? []).length) saveMyUses([...STEPS_GROUP, 'friends']).catch(() => {});
        noteRivalry(rivalryId, 'fast_lane');
        const steps: StepId[] = [];
        if (auth !== 'authorized') steps.push('health');
        if (!user?.username || user?.needsName) steps.push('about');
        setPlan(steps);
        return;
      }
      const [auth, status, welcome, globals, push, offered, houndLater] = await Promise.all([
        health.getAuthorizationStatus().catch(() => null),
        getOnboardingStatus().catch(() => null),
        getWelcome(),
        listGlobalChallenges().catch(() => [] as GlobalChallenge[]),
        getPushPermission().catch(() => null),
        getWelcomePicks().catch(() => null),
        resume ? Promise.resolve(false) : introAfterSignUp(),
      ]);
      if (cancelled) return;
      const saved = welcome?.uses ?? [];
      setUses(saved);
      const joinable = globals.filter((c) => canJoin(c));
      setOpenGlobals(joinable);
      const steps: StepId[] = [];
      if (auth !== 'authorized') steps.push('health');
      // A name and a username, when either is missing.
      if (!user?.username || user?.needsName) steps.push('about');
      // What they'll use Hound for: always for a new account, and when
      // finishing setup if it was never answered.
      if (!resume || saved.length === 0) steps.push('uses');
      // A new account's first games (0349: the 3 Today would have put
      // them in, ticked), or else Jump in: any challenge open to everyone.
      const firstGames = offered && (offered.picks.length > 0 || offered.offer) ? offered : null;
      setPicks(firstGames);
      if (firstGames || joinable.length > 0) steps.push('jump');
      // A new account answers both on one page (Dec 2026, "Connected in 30
      // seconds"): what they'll use Hound for, and the first games under it.
      if (firstGames && steps.includes('uses')) {
        steps.splice(steps.indexOf('uses'), 2, 'start');
      }
      // Notifications, while the phone hasn't been asked (not on web).
      if (push === 'undetermined') steps.push('push');
      // Meet your hound moved to the first Today and the Kennel (0483, On7-On8):
      // the hound is your avatar meanwhile, as the page's default was.
      if (!resume && !houndLater) steps.push('hound');
      if (houndLater) setHoundAvatar(true).catch(() => {});
      // Apple's private email: a captain's invite went to the real one.
      if (!resume && /@privaterelay\.appleid\.com$/i.test(user?.email ?? '') && (await anyRivalryOpen())) {
        steps.splice(steps.includes('about') ? steps.indexOf('about') + 1 : steps.includes('health') ? 1 : 0, 0, 'team');
      }
      if (cancelled) return;
      setPlan(steps);
    })();
    return () => {
      cancelled = true;
    };
    // Planned once, when the wizard opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Done: the welcome's finished, the getting-started Bones paid if
  // they've earned them (Today's "Finish setting up" covers the rest), and
  // on to Today.
  const finish = useCallback(() => {
    finishWelcome().catch(() => {});
    getOnboardingStatus()
      .then(async (s) => {
        if (s && s.healthConnected && s.hasFriend && s.joinedChallenge && !s.rewardClaimed) {
          await claimOnboardingReward();
          notifyBonesChanged();
        }
      })
      .catch(() => {});
    if (rivalryId) noteRivalry(rivalryId, 'fast_done');
    onFinish(rivalryId ?? joinedTeam);
  }, [onFinish, rivalryId, joinedTeam]);

  // Nothing left to set up (finishing setup with everything done).
  useEffect(() => {
    if (plan && plan.length === 0) finish();
  }, [plan, finish]);

  if (!plan || plan.length === 0) {
    return (
      <SafeAreaView style={[styles.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  const step = plan[index];
  const last = index >= plan.length - 1;
  const next = () => (last ? finish() : setIndex((i) => i + 1));
  // Health can't be skipped from the top, only after trying it, and a
  // missing name can't be skipped at all.
  // First games has its own Not now.
  const canSkip = step !== 'health' && !(step === 'about' && user?.needsName) && !(step === 'jump' && picks) && step !== 'start';

  const skip = () => {
    if (step === 'about' && user?.id) markAskedForUsername(user.id);
    // Counts as one of Today's offers, which asks again in a few days.
    if (step === 'push') {
      dismissPushOffer().catch(() => {});
      notePushAsk('wizard', 'later');
    }
    next();
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.root}>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.stepCount}>
            Step {index + 1} of {plan.length}
          </Text>
          <ProgressBar pct={((index + 1) / plan.length) * 100} height={4} />
        </View>
        {canSkip ? (
          <Pressable onPress={skip} hitSlop={10} accessibilityRole="button">
            <Text style={styles.skip}>Skip</Text>
          </Pressable>
        ) : (
          <View style={{ width: 32 }} />
        )}
      </View>

      {team ? (
        <View style={[styles.teamStrip, { borderColor: rivalryHex(team.color) }]}>
          <View style={[styles.teamDot, { backgroundColor: rivalryHex(team.color) }]} />
          <Text style={styles.teamText} numberOfLines={1}>
            You’re on <Text style={{ fontFamily: font.headingSemibold }}>{team.side}</Text> · {team.rivalry}
          </Text>
        </View>
      ) : invite ? (
        <View style={[styles.teamStrip, { borderColor: colors.accent }]}>
          <View style={[styles.teamDot, { backgroundColor: colors.accent }]} />
          <Text style={styles.teamText} numberOfLines={1}>
            {invite.kind === 'friend' ? (
              <>
                You and <Text style={{ fontFamily: font.headingSemibold }}>{invite.name ?? 'your friend'}</Text> are friends
              </>
            ) : invite.kind === 'global' ? (
              <>
                Next: <Text style={{ fontFamily: font.headingSemibold }}>{invite.name ?? 'your challenge'}</Text>
              </>
            ) : (
              <>
                You’re in <Text style={{ fontFamily: font.headingSemibold }}>{invite.name ?? (invite.kind === 'club' ? 'the club' : 'the challenge')}</Text>
              </>
            )}
          </Text>
        </View>
      ) : null}
      {step === 'health' && <HealthStep styles={styles} onNext={next} />}
      {step === 'team' && (
        <TeamStep
          styles={styles}
          onNext={(rid) => {
            if (rid) setJoinedTeam(rid);
            next();
          }}
        />
      )}
      {step === 'about' && <AboutStep styles={styles} onNext={next} />}
      {step === 'uses' && (
        <UsesStep
          styles={styles}
          initialUses={uses}
          onNext={(u) => {
            setUses(u);
            next();
          }}
        />
      )}
      {step === 'start' && picks && (
        <StartStep
          styles={styles}
          initialUses={uses}
          picks={picks.picks}
          offer={picks.offer}
          more={picks.more}
          onNext={(u) => {
            setUses(u);
            next();
          }}
        />
      )}
      {step === 'jump' &&
        (picks ? (
          <FirstGamesStep styles={styles} picks={picks.picks} offer={picks.offer} more={picks.more} onNext={next} />
        ) : (
          <JumpInStep styles={styles} initialGlobals={sortForUses(openGlobals, uses)} onNext={next} />
        ))}
      {step === 'push' && <PushStep styles={styles} onNext={next} />}
      {step === 'hound' && <HoundStep styles={styles} last={last} onNext={next} />}
    </SafeAreaView>
  );
}

type Styles = ReturnType<typeof makeStyles>;

// The shape every step shares: an icon, a title and a line, whatever the
// step needs, and its button(s) at the bottom.
function StepPage({
  styles,
  icon,
  eyebrow,
  title,
  body,
  children,
  footer,
}: {
  styles: Styles;
  icon?: React.ReactNode;
  // A small line over the title (the first step's welcome).
  eyebrow?: string;
  title: string;
  body?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {icon && <View style={styles.badge}>{icon}</View>}
        {eyebrow && <Text style={styles.eyebrow}>{eyebrow}</Text>}
        <Text style={styles.title}>{title}</Text>
        {body && <Text style={styles.body}>{body}</Text>}
        {children}
      </ScrollView>
      {footer && <View style={styles.footer}>{footer}</View>}
    </>
  );
}

// "Joining a team?" (Code3 of the canvas): only for Apple's private email
// while a rivalry is taking people. A code joins now; Skip goes on.
function TeamStep({ styles, onNext }: { styles: Styles; onNext: (rivalryId?: string) => void }) {
  const { colors } = useTheme();
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<CodePreview | null>(null);
  const [joining, setJoining] = useState(false);
  const c = normCode(code);
  useEffect(() => {
    if (c.length !== 6) {
      setPreview(null);
      return;
    }
    let live = true;
    codePreview(c).then((p) => live && setPreview(p)).catch(() => {});
    return () => {
      live = false;
    };
  }, [c]);
  return (
    <StepPage
      styles={styles}
      title="Joining a team?"
      body="You signed in with Apple’s private email, so we can’t match you to your captain’s invite. Enter the team code they shared, or skip."
      footer={
        <Button
          label={joining ? 'Joining…' : preview ? `Join ${preview.side}` : 'No team, keep going'}
          block
          disabled={joining}
          onPress={async () => {
            if (!preview) return onNext();
            setJoining(true);
            try {
              const r = await joinWithCode(c);
              onNext(r.rivalry_id);
            } catch (e) {
              Alert.alert('Couldn’t join', e instanceof Error ? e.message : 'Try again.');
            } finally {
              setJoining(false);
            }
          }}
        />
      }
    >
      <TextInput
        value={prettyCode(code)}
        onChangeText={setCode}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={7}
        placeholder="ABC-123"
        placeholderTextColor={withAlpha(colors.text, 0.3)}
        style={styles.teamCode}
        accessibilityLabel="Team code"
      />
      {preview ? (
        <View style={[styles.teamStrip, { borderColor: rivalryHex(preview.color), marginHorizontal: 0 }]}>
          <View style={[styles.teamDot, { backgroundColor: rivalryHex(preview.color) }]} />
          <Text style={styles.teamText}>
            <Text style={{ fontFamily: font.headingSemibold }}>{preview.side}</Text> · {preview.rivalry} · {preview.teammates} in
          </Text>
        </View>
      ) : null}
    </StepPage>
  );
}

function HealthStep({ styles, onNext }: { styles: Styles; onNext: () => void }) {
  const { colors } = useTheme();
  const health = useHealthProvider();
  const [connecting, setConnecting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // After Connect, the live check (HC1-HC2): what Health actually handed
  // over. Nothing red and it carries on by itself; red stops here with the fix.
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [checkKey, setCheckKey] = useState(0);
  const moved = useRef(false);
  const next = useCallback(() => {
    if (moved.current) return;
    moved.current = true;
    onNext();
  }, [onNext]);
  const onCheck = useCallback(
    (r: CheckResult) => {
      setCheck(r);
      if (r.tone !== 'bad') setTimeout(next, 1500);
    },
    [next],
  );
  const canCheck = health.platform !== 'mock' && !!health.liveReads;

  const android = Platform.OS === 'android';
  const [missing, setMissing] = useState(false);
  const connect = async () => {
    setConnecting(true);
    const result = await health.requestAuthorization().catch(() => 'denied' as const);
    setConnecting(false);
    // Either way, the launch-time health prompt has been dealt with.
    AsyncStorage.setItem(CONNECT_PROMPT_SEEN_KEY, 'true').catch(() => {});
    if (result === 'authorized') {
      if (canCheck) {
        setProblem(null);
        setChecking(true);
      } else onNext();
      return;
    }
    // Plain words, and no "You → Health data" (a tester read it as a typo
    // for "your"): say the You tab.
    setMissing(android && result === 'unavailable');
    setProblem(
      android && result === 'unavailable'
        ? 'Health Connect isn’t set up on this phone yet. Get it (or update it) from Google Play, then tap Try again.'
        : android
          ? 'Health Connect didn’t share your steps with Hound. Tap Open Health Connect, then App permissions → Hound, and turn on Steps. Then come back and tap Try again. Or skip it for now and do it later from the Hound tab → Health data.'
          : `${health.platformLabel} didn’t share your steps with Hound. You can turn it on later from the Hound tab → Health data.`,
    );
  };
  const openHealthConnect = () => {
    if (missing) {
      Linking.openURL('market://details?id=com.google.android.apps.healthdata').catch(() =>
        Linking.openURL('https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata').catch(() => {}),
      );
    } else {
      health.openSettings?.();
    }
  };

  if (checking) {
    const bad = check?.tone === 'bad';
    const fixes = [...new Set((check?.rows ?? []).flatMap((r) => r.fixes ?? []))].filter((f) => f !== 'log');
    return (
      <StepPage
        styles={styles}
        icon={<HeartbeatIcon size={28} color={bad ? colors.amber : colors.accent} weight="fill" />}
        eyebrow="WELCOME TO HOUND · FITNESS WITH FRIENDS"
        title={bad ? 'Hound can’t see your steps yet' : `Connect ${health.platformLabel}`}
        body={
          bad
            ? health.platform === 'ios'
              ? 'Apple Health never tells an app it was turned off, so here’s what Hound could find:'
              : 'Here’s what Hound found in Health Connect:'
            : 'Hound counts your steps, miles and workouts from your phone, so challenges and goals update on their own.'
        }
        footer={
          <>
            {bad ? (
              <>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {fixes.slice(0, 1).map((f) => (
                    <View key={f} style={{ flex: 1 }}>
                      <Button
                        label={FIX_LABEL[f]}
                        variant="primary"
                        block
                        onPress={() => void applyFix(health, f).then((again) => again && setCheckKey((k) => k + 1))}
                      />
                    </View>
                  ))}
                  <View style={{ flex: 1 }}>
                    <Button label="Check again" variant="secondary" block onPress={() => setCheckKey((k) => k + 1)} />
                  </View>
                </View>
                <Button label="Continue without steps" variant="ghost" block onPress={next} />
              </>
            ) : (
              <Button label="Continue" variant="primary" block disabled={!check} onPress={next} />
            )}
          </>
        }
      >
        <View style={{ alignSelf: 'stretch', marginTop: 16 }}>
          <LiveHealthCheck health={health} place="welcome" runKey={checkKey} forceRerun hideFixes onResult={onCheck} />
        </View>
      </StepPage>
    );
  }

  return (
    <StepPage
      styles={styles}
      icon={<HeartbeatIcon size={28} color={colors.accent} weight="fill" />}
      eyebrow="WELCOME TO HOUND · FITNESS WITH FRIENDS"
      title={`Connect ${health.platformLabel}`}
      body="Hound counts your steps, miles and workouts from your phone, so challenges and goals update on their own. It only reads, and you can turn it off anytime."
      footer={
        <>
          {problem && <Text style={styles.problem}>{problem}</Text>}
          {problem && android && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button label={missing ? 'Get Health Connect' : 'Open Health Connect'} variant="secondary" block onPress={openHealthConnect} />
              </View>
              <View style={{ flex: 1 }}>
                <Button label={connecting ? 'Connecting…' : 'Try again'} variant="secondary" block disabled={connecting} onPress={connect} />
              </View>
            </View>
          )}
          {problem ? (
            <Button label="Continue without it" variant="primary" block onPress={onNext} />
          ) : (
            <Button label={connecting ? 'Connecting…' : 'Connect'} variant="primary" block disabled={connecting} onPress={connect} />
          )}
        </>
      }
    />
  );
}

// Notifications: what they're for, then the phone's own prompt (iOS
// shows it only once, so the reasons come first). Allowed or not, on to
// the next page.
function PushStep({ styles, onNext }: { styles: Styles; onNext: () => void }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState(false);
  useEffect(() => notePushAsk('wizard', 'shown'), []);

  const turnOn = async () => {
    if (!user?.id) {
      onNext();
      return;
    }
    setAsking(true);
    notePushAsk('wizard', 'yes');
    const result = await askForPush(user.id).catch(() => null);
    if (result === 'granted' || result === 'denied') notePushAsk('wizard', result);
    setAsking(false);
    if (result === 'granted' || result === null) onNext();
    else setRefused(true);
  };

  const reasons = [
    'A friend nudges you, cheers you on or sends you a challenge',
    'You’re tagged, caught or it’s your turn in a game',
    'A challenge you’re in starts, and how you placed',
    'Your club posts a challenge to join',
  ];

  return (
    <StepPage
      styles={styles}
      icon={<BellRingingIcon size={28} color={colors.accent} weight="fill" />}
      title="Turn on notifications"
      body="Hound’s games happen while you’re out walking. Notifications tell you when it’s your move, so nothing passes you by."
      footer={
        <>
          {refused && (
            <Text style={styles.problem}>No problem. You can turn them on any time in your phone&rsquo;s Settings → Hound → Notifications.</Text>
          )}
          {refused ? (
            <Button label="Continue" variant="primary" block onPress={onNext} />
          ) : (
            <Button label={asking ? 'Asking…' : 'Turn on notifications'} variant="primary" block disabled={asking} onPress={turnOn} />
          )}
        </>
      }
    >
      <Card style={{ gap: 10 }} elevated={false}>
        {reasons.map((r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <CheckIcon size={16} color={colors.green} weight="bold" style={{ marginTop: 2 }} />
            <Text style={[styles.body, { flex: 1, textAlign: 'left', marginTop: 0 }]}>{r}</Text>
          </View>
        ))}
        <Text style={[styles.body, { textAlign: 'left', marginTop: 0, fontSize: 13 }]}>
          No marketing. Change what you get any time in Settings.
        </Text>
      </Card>
    </StepPage>
  );
}

// Page 2: what to call you. A name when sign-up didn't bring one (Sign in
// with Apple only shares it the first time) and an optional username for
// leaderboards (0030_username.sql; friends still see the name).
function AboutStep({ styles, onNext }: { styles: Styles; onNext: () => void }) {
  const { user, updateUser } = useAuth();
  const askName = !!user?.needsName;
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const form = useUsernameForm(askName ? name : undefined);
  const hasUsername = !!user?.username;
  const ready = (!askName || name.trim().length > 0) && (!form.trimmed || form.valid);

  const save = async () => {
    setSaving(true);
    setProblem(null);
    try {
      if (askName) {
        const saved = await setMyName(name);
        updateUser({ name: saved.name, initials: saved.initials, needsName: false });
      }
      // A username is optional: none typed keeps their name.
      if (!hasUsername) {
        if (form.trimmed) {
          if (!(await form.save())) return;
        } else {
          form.keepName();
        }
      }
      onNext();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not save that. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <StepPage
      styles={styles}
      title="About you"
      body="What to call you on Hound."
      footer={
        <>
          {(problem ?? form.problem) && <Text style={styles.problem}>{problem ?? form.problem}</Text>}
          <Button label={saving || form.saving ? 'Saving…' : 'Next'} variant="primary" block disabled={!ready || saving || form.saving} onPress={save} />
        </>
      }
    >
      <View style={styles.section}>
        {askName && (
          <TextField
            label="Your name"
            value={name}
            onChangeText={(v: string) => {
              setName(v);
              setProblem(null);
            }}
            placeholder="Jordan Lee"
            maxLength={40}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
          />
        )}
        {!hasUsername && (
          <>
            <Text style={styles.sectionLabel}>A USERNAME, IF YOU LIKE</Text>
            <Text style={styles.optionDetail}>Shown on leaderboards and in challenges instead of your name. Friends still see your name.</Text>
            <UsernameFields form={form} autoFocus={false} />
          </>
        )}
      </View>

    </StepPage>
  );
}

// Page 3: "What will you use Hound for?" (0272; five boxes since Dec 2026).
// "Set up" saves them (profiles.hound_uses) and sets up only what needs no
// question, so the wizard gets to Today fast (Steve, Dec 2026): a step goal
// if there isn't one, a water goal. Fasting puts Fasting in Your day (Start);
// Fasting asks the age question on the first open. Steps & workouts also puts
// Move in Your day (Move's strength goal is asked there, later). Train for a
// race is a card on Today until a plan's made. Games with friends puts the
// challenges in Jump in, next.
// Saves what they ticked and sets up what needs no question: a step goal
// if missing, a water goal.
function useSaveUses(initialUses: HoundUse[]) {
  const { goals, addGoal } = useGoals();
  const water = useWater();
  return async (picked: UseId[]): Promise<HoundUse[]> => {
    // Anything not on the list (breathless, before 0272's) stays.
    const uses: HoundUse[] = usesFromPicked(picked, initialUses);
    await saveMyUses(uses);
    if (picked.includes('steps') && goals.length < MAX_GOALS && !goals.some((g) => g.metric === 'steps' && g.period === 'day')) {
      const draft: GoalDraft = { metric: 'steps', period: 'day', target: DEFAULT_STEPS_GOAL, activity: null, label: null };
      addGoal(draft).catch(() => {});
    }
    if (picked.includes('water') && !water.goal) water.setGoal(DEFAULT_WATER_GOAL).catch(() => {});
    return uses;
  };
}

function UsesStep({
  styles,
  initialUses,
  onNext,
}: {
  styles: Styles;
  initialUses: HoundUse[];
  onNext: (uses: HoundUse[]) => void;
}) {
  const saveUses = useSaveUses(initialUses);
  const [picked, setPicked] = useState<UseId[]>(pickedFromUses(initialUses));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const toggle = (id: UseId) => setPicked((cur) => (cur.includes(id) ? cur.filter((u) => u !== id) : [...cur, id]));

  const save = async () => {
    setSaving(true);
    setProblem(null);
    try {
      onNext(await saveUses(picked));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not save that. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <StepPage
      styles={styles}
      title="What will you use Hound for?"
      body="Tick all that fit. Hound sets each one up for you, and you can change them any time in Settings."
      footer={
        <>
          {problem && <Text style={styles.problem}>{problem}</Text>}
          <Button
            label={saving ? 'Setting up…' : picked.length ? `Set up ${picked.length}` : 'Tick at least one'}
            variant="primary"
            block
            disabled={saving || picked.length === 0}
            onPress={save}
          />
        </>
      }
    >
      <UsesPicker picked={picked} onToggle={toggle} />
    </StepPage>
  );
}

// A new account's uses and first games on one page (Dec 2026, "Connected in
// 30 seconds": one tap fewer, and the games are seen beside why they're
// here). The same picker and the same three Globals, ticked, as the two
// pages it replaces; one button saves both.
function StartStep({
  styles,
  initialUses,
  picks,
  offer,
  more,
  onNext,
}: {
  styles: Styles;
  initialUses: HoundUse[];
  picks: WelcomePick[];
  offer: WelcomePick | null;
  more: number;
  onNext: (uses: HoundUse[]) => void;
}) {
  const saveUses = useSaveUses(initialUses);
  const [picked, setPicked] = useState<UseId[]>(pickedFromUses(initialUses));
  const [keep, setKeep] = useState<Set<string>>(new Set(picks.map((p) => p.id)));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const toggle = (id: UseId) => setPicked((cur) => (cur.includes(id) ? cur.filter((u) => u !== id) : [...cur, id]));
  const n = keep.size;

  const save = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const uses = await saveUses(picked);
      await joinWelcomePicks([...keep]);
      onNext(uses);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not save that. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <StepPage
      styles={styles}
      title="What will you use Hound for?"
      body="Tick all that fit. You can change them any time in Settings."
      footer={
        <>
          {problem && <Text style={styles.problem}>{problem}</Text>}
          <Button
            label={saving ? 'Setting up…' : picked.length === 0 ? 'Tick at least one' : n === 0 ? 'Set up' : n === 1 ? 'Set up and play 1 game' : `Set up and play ${n} games`}
            variant="primary"
            block
            disabled={saving || picked.length === 0}
            onPress={save}
          />
        </>
      }
    >
      <UsesPicker picked={picked} onToggle={toggle} />
      <Text style={[styles.title, { fontSize: 18, marginTop: 8 }]}>Your first games</Text>
      <Text style={styles.body}>{picks.length ? 'Hound picked these. Keep the ones you like.' : 'Tap to join.'}</Text>
      <FirstGamesList styles={styles} picks={picks} offer={offer} keep={keep} setKeep={setKeep} />
      {more > 0 && <Text style={[styles.optionDetail, { textAlign: 'center' }]}>+ {more} more in Games, any time</Text>}
    </StepPage>
  );
}

// Jump in's challenges, the ones that fit what they ticked first.
function sortForUses(list: GlobalChallenge[], uses: HoundUse[]): GlobalChallenge[] {
  const fit = (c: GlobalChallenge) =>
    (uses.includes('steps') && (c.kind === 'steps' || c.kind === 'distance') ? 2 : 0) +
    ((uses.includes('workouts') || uses.includes('strength') || uses.includes('activities')) && (c.kind === 'bingo' || c.kind === 'seventyfive') ? 1 : 0) +
    ((uses.includes('fasting') || uses.includes('water')) && (c.kind === 'checklist' || c.kind === 'streak') ? 1 : 0);
  return list.map((c, i) => ({ c, i, f: fit(c) })).sort((a, b) => b.f - a.f || a.i - b.i).map((x) => x.c);
}

// Page 4 for a new account (0349; Steve, Dec 2026: the wizard asked to
// join, then Today said "you're already in"): the 3 Globals Hound picked,
// ticked. Keep the ones you like; you're in only those, and Today doesn't
// add any or show "You're in".
function FirstGamesStep({ styles, picks, offer, more, onNext }: { styles: Styles; picks: WelcomePick[]; offer: WelcomePick | null; more: number; onNext: () => void }) {
  const { colors } = useTheme();
  const [keep, setKeep] = useState<Set<string>>(new Set(picks.map((p) => p.id)));
  const [busy, setBusy] = useState(false);
  const kennel = useWizardKennel();
  const go = async () => {
    setBusy(true);
    try {
      await joinWelcomePicks([...keep]);
    } catch (e) {
      Alert.alert("Couldn't join", e instanceof Error ? e.message : 'Try again.');
      setBusy(false);
      return;
    }
    setBusy(false);
    onNext();
  };
  const n = keep.size;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.firstPage}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <HoundArt rank="pup" mood="happy" size={84} animate={false} variant="avatar" ears={kennel?.ears} coatId={kennel?.coatId} />
          <View style={[styles.firstBubble, { backgroundColor: colors.surface }]}>
            <Text style={styles.firstBubbleText}>
              {picks.length === 0 ? 'Here’s the one everyone’s talking about. Want in?' : `I picked ${picks.length === 1 ? 'a game' : `${picks.length} games`} everyone’s playing. Keep the ones you like!`}
            </Text>
          </View>
        </View>
        <Text style={styles.title}>Your first games</Text>
        <FirstGamesList styles={styles} picks={picks} offer={offer} keep={keep} setKeep={setKeep} />
        {more > 0 && <Text style={[styles.optionDetail, { textAlign: 'center' }]}>+ {more} more on Challenges, any time</Text>}
      </ScrollView>
      <View style={styles.footer}>
        <Button label={busy ? 'Joining…' : n === 0 ? 'Not now' : n === 1 ? 'Play this one' : `Play these ${n}`} variant={n === 0 ? 'secondary' : 'primary'} block disabled={busy} onPress={go} />
      </View>
    </View>
  );
}

// The first games, each a row to tick. The offer (0539, the Global Admin has
// in the yard) comes first in gold, never ticked for them (Steve, Dec 31 2026:
// shown and offered, never joined for them).
function FirstGamesList({
  styles,
  picks,
  offer,
  keep,
  setKeep,
}: {
  styles: Styles;
  picks: WelcomePick[];
  offer?: WelcomePick | null;
  keep: Set<string>;
  setKeep: React.Dispatch<React.SetStateAction<Set<string>>>;
}) {
  const { colors } = useTheme();
  const rows: { p: WelcomePick; featured: boolean }[] = [...(offer ? [{ p: offer, featured: true }] : []), ...picks.map((p) => ({ p, featured: false }))];
  return (
    <>
      {rows.map(({ p, featured }) => {
        const on = keep.has(p.id);
        const Icon = kindIcon(p.kind);
        // A Move points year says its smallest goal as time a day, the way its
        // goal rows do (Steve: millions of Move points mean nothing yet).
        const days = Math.max(1, Math.round((new Date(p.endsAt).getTime() - new Date(p.startsAt).getTime()) / 86_400_000));
        const line = featured && p.points
          ? `You vs you · from ${goalMoveTime(EXT_POINT_GOALS[0], days)} a day`
          : featured && p.extended
            ? 'You vs you · pick your own goal'
            : (KIND_INFO.find((k) => k.kind === p.kind)?.summary ?? '');
        const startNote =
          featured && on && p.points ? 'You’ll pick your goal when you open it.' : null;
        const tint = featured ? colors.gold : colors.accent;
        return (
          <Pressable
            key={p.id}
            onPress={() =>
              setKeep((cur) => {
                const next = new Set(cur);
                if (next.has(p.id)) next.delete(p.id);
                else next.add(p.id);
                return next;
              })
            }
            style={[
              styles.firstRow,
              featured && { flexWrap: 'wrap', rowGap: 8 },
              {
                borderColor: featured || on ? tint : 'transparent',
                backgroundColor: on ? withAlpha(tint, 0.12) : featured ? withAlpha(tint, 0.06) : colors.surface,
              },
            ]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityHint={featured ? 'Not ticked for you. Tap to join.' : undefined}
          >
            {featured && (
              <Text style={[styles.optionDetail, { width: '100%', color: tint, fontFamily: font.headingSemibold, letterSpacing: 0.5 }]}>
                ⭐ {p.extended ? 'THIS YEAR’S CHALLENGE' : 'FEATURED'}
              </Text>
            )}
            <View style={[styles.firstIcon, { backgroundColor: withAlpha(colors.text, 0.08) }]}>
              <Icon size={24} color={colors.text} weight="bold" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.optionName}>{p.name}</Text>
              {!!line && (
                <Text style={styles.optionDetail} numberOfLines={1}>
                  {line}
                </Text>
              )}
            </View>
            <View style={[styles.firstTick, { borderColor: on ? tint : withAlpha(colors.text, 0.35), backgroundColor: on ? tint : 'transparent' }]}>
              {on && <Text style={{ color: '#fff', fontFamily: font.headingSemibold }}>✓</Text>}
            </View>
            {!!startNote && <Text style={[styles.optionDetail, { width: '100%' }]}>{startNote}</Text>}
          </Pressable>
        );
      })}
    </>
  );
}

// Your hound's look for the wizard's bubble (named on the last page).
function useWizardKennel(): Kennel | null {
  const [k, setK] = useState<Kennel | null>(null);
  useEffect(() => {
    getKennel()
      .then(setK)
      .catch(() => {});
  }, []);
  return k;
}

// Page 4: the challenges open to everyone, each with its own Join, as many
// as they like. Or none: they're on Today too, and starting their own is
// one tap from there.
function JumpInStep({
  styles,
  initialGlobals,
  onNext,
}: {
  styles: Styles;
  initialGlobals: GlobalChallenge[];
  onNext: () => void;
}) {
  const { colors } = useTheme();
  const currencyName = useCurrencyName();
  const [globals, setGlobals] = useState<GlobalChallenge[]>(initialGlobals);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [joinedIds, setJoinedIds] = useState<Set<string>>(new Set());

  // Refresh once on open: the list was fetched when the wizard was
  // planned, and a window may have closed since.
  useEffect(() => {
    listGlobalChallenges()
      .then((all) => setGlobals(all.filter((c) => canJoin(c))))
      .catch(() => {});
  }, []);

  const join = async (c: GlobalChallenge) => {
    setJoiningId(c.id);
    try {
      await joinGlobalChallenge(c.id);
      setJoinedIds((cur) => new Set(cur).add(c.id));
    } catch (e) {
      Alert.alert("Couldn't join", e instanceof Error ? e.message : 'Try again.');
    } finally {
      setJoiningId(null);
    }
  };

  const inOne = joinedIds.size > 0;

  return (
    <StepPage
      styles={styles}
      icon={<TrophyIcon size={28} color={colors.accent} weight="fill" />}
      title="Jump in"
      body="Challenges are where Hound gets fun. These are open to everyone: join as many as you like, and each one shows up on Today."
      footer={<Button label="Next" variant={inOne ? 'primary' : 'secondary'} block onPress={onNext} />}
    >
      {globals.length > 0 && (
        <View style={styles.section}>
          {globals.map((c) => {
            const typeName = c.kind === 'hunt' ? huntKindName() : (CHALLENGE_TYPES.find((t) => t.id === c.kind)?.name ?? 'Challenge');
            const isJoined = joinedIds.has(c.id) || c.joined;
            const deadline = joinDeadlineLine(c);
            return (
              <Card key={c.id} style={styles.panelRow} elevated={false}>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.optionName}>{c.name}</Text>
                  <Text style={styles.optionDetail}>
                    {typeName} · {globalTimingLine(c)} · {c.participantCount} {c.participantCount === 1 ? 'player' : 'players'}
                    {c.prizes ? ` · 1st wins ${c.prizes[0]} ${currencyName}` : ''}
                  </Text>
                  {deadline && <Text style={styles.optionDetail}>{deadline}</Text>}
                  {c.sponsor && <SponsorLine challengeId={c.id} sponsor={c.sponsor} />}
                </View>
                <Button
                  label={isJoined ? 'Joined' : joiningId === c.id ? 'Joining…' : 'Join'}
                  variant={isJoined ? 'secondary' : 'primary'}
                  small
                  disabled={isJoined || joiningId !== null}
                  onPress={() => join(c)}
                />
              </Card>
            );
          })}
        </View>
      )}

      {inOne && <Text style={styles.success}>You’re in. {joinedIds.size === 1 ? 'It’s' : 'They’re'} on Today from now on.</Text>}
    </StepPage>
  );
}

const FREE_COATS = KENNEL_ITEMS.filter((i) => i.slot === 'coat' && i.costBones === 0);

function HoundStep({
  styles,
  last,
  onNext,
  title = 'Meet your hound',
  body = 'They’re happy when you hit your goals, and grow as you level up. Name them and pick a look.',
  button,
  withName = true,
}: {
  styles: Styles;
  last: boolean;
  onNext: () => void;
  title?: string;
  body?: string;
  // The button's word (the Kennel's first visit says Done).
  button?: string;
  // The Kennel's first visit: the name was asked on Today.
  withName?: boolean;
}) {
  const { colors } = useTheme();
  const [kennel, setKennelState] = useState<Kennel | null>(null);
  const [name, setName] = useState('');
  const [coatId, setCoatId] = useState<string | null>(null);
  const [ears, setEars] = useState<HoundEars>('floppy');
  const [asAvatar, setAsAvatar] = useState(true);
  const [saving, setSaving] = useState(false);
  // Or a photo of their dog as the avatar (0191, from 1.2.0): checked
  // here, used on Next. The photo's look can style the hound too.
  const photos = canAddPhoto();
  const [avatarChoice, setAvatarChoice] = useState<'hound' | 'dog'>('hound');
  const [dog, setDog] = useState<{ uri: string; photoId: string; look: DogLook } | null>(null);
  const [checking, setChecking] = useState(false);
  const [useLook, setUseLook] = useState(true);
  const [lookRest, setLookRest] = useState<{ tail: HoundTail; markings: HoundMarkings } | null>(null);

  const pickDog = async () => {
    try {
      const photo = await pickPhoto('library');
      if (!photo) return;
      setChecking(true);
      const result = await checkPhoto(photo.base64);
      if (!result.ok) {
        Alert.alert(result.limit ? 'That’s enough for today' : 'That doesn’t look like a dog', result.reason);
        return;
      }
      setDog({ uri: photo.uri, photoId: result.photoId, look: result.look });
      setAvatarChoice('dog');
      applyLook(result.look, true);
    } catch (e) {
      Alert.alert('Your dog’s photo', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setChecking(false);
    }
  };

  // The free parts of the dog's look go on the hound shown here (a coat
  // only if it's a free one); the rest is saved on Next.
  const applyLook = (look: DogLook, on: boolean) => {
    setUseLook(on);
    if (!on || !kennel) {
      setEars(kennel?.ears ?? 'floppy');
      setCoatId(kennel?.coatId ?? null);
      setLookRest(null);
      return;
    }
    setEars(look.ears);
    if (look.coat === null || FREE_COATS.some((c) => c.id === look.coat)) setCoatId(look.coat);
    setLookRest({ tail: look.tail, markings: look.markings });
  };

  useEffect(() => {
    getKennel()
      .then((k) => {
        setKennelState(k);
        setName(k.name);
        setCoatId(k.coatId);
        setEars(k.ears);
      })
      .catch(() => {});
  }, []);

  const save = async () => {
    if (!kennel) return onNext();
    setSaving(true);
    try {
      const trimmed = name.trim();
      if (withName) {
        // Through 0483's call, so the first Today knows the hound has its
        // name and doesn't ask again (a wizard that kept this page, e.g. when
        // the intro check failed as it opened, used to set only the Kennel).
        await nameHound(trimmed && trimmed !== kennel.name ? trimmed : null).catch(async (e) => {
          // A server without hound_intro_name: the Kennel's own call, as before.
          if (/hound_intro_name|function/i.test(e instanceof Error ? e.message : '') && trimmed && trimmed !== kennel.name) {
            await setKennel(trimmed, null);
          } else throw e;
        });
      } else if (trimmed && trimmed !== kennel.name) await setKennel(trimmed, null);
      if (coatId !== kennel.coatId) {
        if (coatId && !kennel.owned.includes(coatId)) await buyKennelItem(coatId);
        await equipKennelItem('coat', coatId);
      }
      if (ears !== kennel.ears || lookRest) await setKennelLook({ ears, ...(lookRest ?? {}) });
      if (avatarChoice === 'dog' && dog) {
        await chooseDogPhoto(dog.photoId);
        if (!withName) noteHoundIntro('photo');
      }
      else if (asAvatar) await setHoundAvatar(true);
    } catch (e) {
      Alert.alert('Your hound', e instanceof Error ? e.message : 'Some of that didn’t save. You can change it in the Kennel.');
    }
    setSaving(false);
    onNext();
  };

  return (
    <StepPage
      styles={styles}
      title={title}
      body={body}
      footer={<Button label={saving ? 'Saving…' : button ?? (last ? 'Go to Today' : 'Next')} variant="primary" block disabled={saving || !kennel} onPress={save} />}
    >
      <View style={styles.houndArt}>
        <HoundArt rank="pup" mood="happy" coatId={coatId} ears={ears} tail={lookRest?.tail} markings={lookRest?.markings} size={130} />
      </View>
      {kennel ? (
        <View style={{ gap: 16, alignSelf: 'stretch' }}>
          {withName && <TextField label="Name" value={name} onChangeText={setName} maxLength={20} autoCorrect={false} />}
          <View style={{ gap: 8 }}>
            <Text style={styles.panelLabel}>Coat</Text>
            <View style={styles.swatches}>
              {[{ id: null as string | null, color: TAN_SWATCH, name: 'Tan' }, ...FREE_COATS].map((c) => {
                const on = coatId === c.id;
                return (
                  <Pressable
                    key={c.id ?? 'tan'}
                    onPress={() => setCoatId(c.id)}
                    accessibilityRole="button"
                    accessibilityLabel={c.name}
                    accessibilityState={{ selected: on }}
                    style={[styles.swatch, { backgroundColor: c.color }, on && styles.swatchOn]}
                  >
                    {on && <CheckIcon size={14} weight="bold" color="#fff" />}
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={styles.panelLabel}>Ears</Text>
            <View style={styles.swatches}>
              {EAR_OPTIONS.map((o) => (
                <Pressable
                  key={o.id}
                  onPress={() => setEars(o.id)}
                  style={ears === o.id ? [styles.pill, styles.pillOn] : styles.pill}
                  accessibilityRole="button"
                  accessibilityState={{ selected: ears === o.id }}
                >
                  <Text style={ears === o.id ? [styles.pillText, styles.pillTextOn] : styles.pillText}>{o.name}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          {photos ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.panelLabel}>Your avatar</Text>
              <Pressable
                onPress={() => setAvatarChoice('hound')}
                style={avatarChoice === 'hound' ? [styles.option, styles.optionOn] : styles.option}
                accessibilityRole="radio"
                accessibilityState={{ checked: avatarChoice === 'hound' }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.optionName}>{name.trim() || 'Your hound'}</Text>
                  <Text style={styles.optionDetail}>Your hound next to your name on leaderboards and with friends.</Text>
                </View>
                {avatarChoice === 'hound' ? (
                  <CheckCircleIcon size={22} color={colors.accent} weight="fill" />
                ) : (
                  <CircleIcon size={22} color={withAlpha(colors.text, 0.3)} />
                )}
              </Pressable>
              <Pressable
                onPress={checking ? undefined : dog ? () => setAvatarChoice('dog') : pickDog}
                style={avatarChoice === 'dog' ? [styles.option, styles.optionOn] : styles.option}
                accessibilityRole="radio"
                accessibilityState={{ checked: avatarChoice === 'dog', busy: checking }}
              >
                {dog ? <Image source={{ uri: dog.uri }} style={{ width: 44, height: 44, borderRadius: 22 }} /> : null}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.optionName}>{checking ? 'Checking it’s a dog…' : dog ? 'A photo of my dog · checked' : 'A photo of my dog'}</Text>
                  <Text style={styles.optionDetail}>
                    {dog ? 'Friends see it; everyone else sees your hound. Tap to pick another.' : 'Friends see it, others see your hound. Hound can give your hound your dog’s look too.'}
                  </Text>
                </View>
                {checking ? (
                  <ActivityIndicator color={colors.accent} />
                ) : avatarChoice === 'dog' ? (
                  <CheckCircleIcon size={22} color={colors.accent} weight="fill" />
                ) : (
                  <CircleIcon size={22} color={withAlpha(colors.text, 0.3)} />
                )}
              </Pressable>
              {dog && avatarChoice === 'dog' && (
                <Pressable onPress={pickDog} accessibilityRole="button">
                  <Text style={[styles.optionDetail, { color: colors.accentActive, textAlign: 'center' }]}>Pick a different photo</Text>
                </Pressable>
              )}
              {dog && (
                <Pressable
                  onPress={() => applyLook(dog.look, !useLook)}
                  style={useLook ? [styles.option, styles.optionOn] : styles.option}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: useLook }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.optionName}>Give {name.trim() || 'your hound'} your dog’s look</Text>
                    <Text style={styles.optionDetail}>Ears, tail, markings and a free coat now. Other coats and breeds are in the Kennel.</Text>
                  </View>
                  {useLook ? (
                    <CheckCircleIcon size={22} color={colors.accent} weight="fill" />
                  ) : (
                    <CircleIcon size={22} color={withAlpha(colors.text, 0.3)} />
                  )}
                </Pressable>
              )}
            </View>
          ) : (
          <Pressable
              onPress={() => setAsAvatar((v) => !v)}
              style={asAvatar ? [styles.option, styles.optionOn] : styles.option}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: asAvatar }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.optionName}>Use as my avatar</Text>
                <Text style={styles.optionDetail}>Your hound shows next to your name on leaderboards and with friends.</Text>
              </View>
              {asAvatar ? (
                <CheckCircleIcon size={22} color={colors.accent} weight="fill" />
              ) : (
                <CircleIcon size={22} color={withAlpha(colors.text, 0.3)} />
              )}
            </Pressable>
          )}
        </View>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
    </StepPage>
  );
}

// The Kennel's first visit after the first meal (0483, On8): "make <name>
// yours", the wizard's hound page without the name (asked on Today).
export function MakeHoundYours({ name, onDone, onSkip }: { name: string; onDone: () => void; onSkip: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.root}>
      <View style={[styles.header, { justifyContent: 'flex-end' }]}>
        <Pressable onPress={onSkip} hitSlop={10} accessibilityRole="button">
          <Text style={styles.skip}>Later</Text>
        </Pressable>
      </View>
      <HoundStep
        styles={styles}
        last
        withName={false}
        title={`Fed! Now make ${name} yours`}
        body="Pick a coat and ears, or give them your own dog’s look. You can change it any time here in the Kennel."
        button="Done"
        onNext={onDone}
      />
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4 },
    teamStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginHorizontal: 20, marginTop: 8 },
    teamDot: { width: 10, height: 10, borderRadius: 5 },
    teamText: { flex: 1, fontSize: 13.5, color: colors.text },
    teamCode: { fontSize: 26, letterSpacing: 4, fontFamily: font.heading, color: colors.text, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18), borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, marginTop: 8 },
    stepCount: { fontSize: 12, letterSpacing: 0.4, color: withAlpha(colors.text, 0.55) },
    skip: { fontFamily: font.heading, fontSize: 15, color: colors.accentActive },
    page: { padding: 20, paddingTop: 28, gap: 16, alignItems: 'center' },
    badge: {
      width: 56,
      height: 56,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(colors.accent, 0.12),
    },
    eyebrow: { fontFamily: font.headingSemibold, fontSize: 11, letterSpacing: 1.5, color: colors.accentActive, textAlign: 'center' },
    title: { fontFamily: font.headingSemibold, fontSize: 26, letterSpacing: -0.4, color: colors.text, textAlign: 'center' },
    body: { fontSize: 15, lineHeight: 21, color: withAlpha(colors.text, 0.7), textAlign: 'center', maxWidth: 420 },
    footer: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 10 },
    firstPage: { padding: 20, paddingTop: 16, gap: 14 },
    firstBubble: { flex: 1, borderRadius: 18, borderBottomLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 12 },
    firstBubbleText: { fontFamily: font.headingSemibold, fontSize: 16, lineHeight: 21, color: colors.text },
    firstRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 12, borderWidth: 2 },
    firstIcon: { width: 46, height: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    firstTick: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    problem: { fontSize: 13, color: colors.amber, textAlign: 'center' },
    success: { fontSize: 13.5, color: colors.accentActive, textAlign: 'center' },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 14,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.12),
      backgroundColor: colors.surface,
    },
    optionOn: { borderColor: colors.accent, borderWidth: 1.5, backgroundColor: withAlpha(colors.accent, 0.1) },
    optionName: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    optionDetail: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    panel: { gap: 10, alignSelf: 'stretch' },
    panelRow: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch' },
    section: { gap: 10, alignSelf: 'stretch', marginTop: 4 },
    sectionLabel: { fontFamily: font.headingSemibold, fontSize: 11.5, letterSpacing: 0.8, color: withAlpha(colors.text, 0.55) },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.15),
      backgroundColor: colors.surface,
    },
    chipOn: { borderColor: colors.accent, borderWidth: 1.5, backgroundColor: withAlpha(colors.accent, 0.12) },
    chipText: { fontSize: 13.5, color: withAlpha(colors.text, 0.75) },
    chipTextOn: { fontFamily: font.heading, color: colors.accentActive },
    panelLabel: { fontSize: 12, letterSpacing: 0.4, color: withAlpha(colors.text, 0.55) },
    code: { fontFamily: font.headingSemibold, fontSize: 28, letterSpacing: 2, color: colors.text },
    codeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
    rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    houndArt: {
      width: 160,
      height: 160,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(colors.amber, 0.08),
      overflow: 'hidden',
    },
    swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    swatch: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: 'transparent',
    },
    swatchOn: { borderColor: colors.accent },
    pill: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.15),
    },
    pillOn: { borderColor: colors.accent, borderWidth: 1.5, backgroundColor: withAlpha(colors.accent, 0.12) },
    pillText: { fontSize: 14, color: withAlpha(colors.text, 0.7) },
    pillTextOn: { fontFamily: font.heading, color: colors.accentActive },
  });
}
