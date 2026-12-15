import React, { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useFocusEffect } from '@react-navigation/native';
import {
  BoneIcon,
  CaretRightIcon,
  ChartLineUpIcon,
  CoatHangerIcon,
  DogIcon,
  GearSixIcon,
  HeartbeatIcon,
  QuestionIcon,
  TargetIcon,
  UsersThreeIcon,
  TrophyIcon,
  MapTrifoldIcon,
  ForkKnifeIcon,
  RankingIcon,
  LightningIcon,
  PlusCircleIcon,
  FootprintsIcon,
  InstagramLogoIcon,
  FacebookLogoIcon,
  FlagBannerIcon,
} from 'phosphor-react-native';
import { cachedRivalries, myRivalries, type RivalryRow } from '../rivalries/rivalriesApi';
import { Avatar } from '../components/Avatar';
import { Card } from '../components/Card';
import { ProgressBar } from '../components/ProgressBar';
import { useTheme } from '../theme/ThemeContext';
import { color, font, withAlpha, type Palette } from '../theme/tokens';
import { useAuth } from '../auth/AuthContext';
import { useHealthProvider } from '../health/HealthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { getMyHoundScore, type HoundScore } from '../challenges/scoreApi';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';
import { getMyEquippedCosmetics, type EquippedCosmetics } from '../cosmetics/cosmeticsApi';
import { AvatarSheet } from '../dogPhotos/AvatarSheet';
import { PencilSimpleIcon } from 'phosphor-react-native';
import { listAchievements, listEarnedAchievements } from '../achievements/achievementsApi';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { useGoals } from '../goals/GoalsContext';
import { HOUND_LEVELS } from '../goals/hound';
import { BonesSheet } from '../components/BonesSheet';
import type { HealthAuthStatus } from '../health/types';
import { getMyJourney, type MyJourney } from '../journeys/journeyApi';
import { isLive, myPackFuns } from '../packFun/packFunApi';
import { getMyFasting, type MyFasting } from '../fasting/fastingApi';
import { planLabel } from '../fasting/fasting';
import { getMyMove } from '../move/moveApi';
import { fmtPts } from '../move/move';
import { useMyUses } from '../onboarding/myUses';
import { fastingPillar, movePillar } from '../home/pillars';

// The You tab: who you are and how you're doing (level, Hound Score,
// Bones), then the places that are about you, by Hound's pillars like
// Today (the streamlining, Steve Nov 2026): Steps & workouts, Fasting and
// Move (for the people who use them, the same rule as Your day), then Fun
// & friends and the app itself. Everything here used to
// be spread across Settings, the Data and Connect tabs, and icons in the
// top bar. Tapping Bones explains how to earn and spend them. Journeys
// are a row in Your progress, not a card (Steve, Nov 2026: the big card
// took over the tab); Today has its own tile while you're on one.
export function YouScreen({
  onOpenGoals,
  onOpenStats,
  onOpenAchievements,
  onOpenLocker,
  onOpenKennel,
  onOpenJourney,
  onPickJourney,
  onOpenPackFun,
  onOpenHealthData,
  onOpenMove,
  onOpenMoveLog,
  onOpenSnack,
  onOpenFasting,
  onOpenFastingBoard,
  onOpenSettings,
  onOpenHelp,
  onOpenTeamCode,
  onOpenRivalry,
}: {
  onOpenGoals: () => void;
  onOpenStats: () => void;
  onOpenAchievements: () => void;
  onOpenLocker: () => void;
  onOpenKennel: () => void;
  onOpenJourney: () => void;
  onPickJourney: () => void;
  onOpenPackFun: () => void;
  onOpenHealthData: () => void;
  // Move (0270): log an activity, start a routine, log strength.
  onOpenMove: () => void;
  onOpenMoveLog: () => void;
  onOpenSnack: () => void;
  onOpenFasting: () => void;
  onOpenFastingBoard: () => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  // Rivalries (0411): your team's page, or Got a team code?
  onOpenTeamCode?: () => void;
  onOpenRivalry?: (rivalryId: string) => void;
}) {
  const { user } = useAuth();
  const health = useHealthProvider();
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const currencyName = useCurrencyName();
  const { goals, houndLevel } = useGoals();

  // Null until loaded (or if it fails): the numbers just don't show,
  // rather than a guessed 0.
  const [rivalries, setRivalries] = useState<RivalryRow[] | null>(cachedRivalries());
  useEffect(() => {
    if (isSupabaseConfigured) myRivalries().then(setRivalries).catch(() => {});
  }, []);
  const rivalry = (rivalries ?? []).find((r) => r.my_side && r.phase !== 'over') ?? null;
  const [houndScore, setHoundScore] = useState<HoundScore | null>(null);
  const [equipped, setEquipped] = useState<EquippedCosmetics | null>(null);
  const [achievementCounts, setAchievementCounts] = useState<{ earned: number; total: number } | null>(null);
  const [healthStatus, setHealthStatus] = useState<HealthAuthStatus | null>(null);
  const [bonesOpen, setBonesOpen] = useState(false);
  // Your avatar (tap it): dog photo, hound or icon.
  const [avatarOpen, setAvatarOpen] = useState(false);
  // undefined until loaded, so the card doesn't flash "Start a Journey".
  const [journey, setJourney] = useState<MyJourney | null | undefined>(undefined);
  // Pack Activities' row says when one is live or coming up.
  const [packFunDetail, setPackFunDetail] = useState<string | null>(null);
  // Which pillars to show, and their one-line details.
  const uses = useMyUses();
  const [fasting, setFasting] = useState<MyFasting | null>(null);
  const [movePts, setMovePts] = useState<number | null>(null);
  useFocusEffect(
    useCallback(() => {
      health
        .getAuthorizationStatus()
        .then(setHealthStatus)
        .catch(() => setHealthStatus(null));
      if (!isSupabaseConfigured || !user?.id) return;
      const userId = user.id;
      getMyHoundScore(userId)
        .then(setHoundScore)
        .catch(() => setHoundScore(null));
      getMyEquippedCosmetics(userId)
        .then(setEquipped)
        .catch(() => setEquipped(null));
      Promise.all([listAchievements(), listEarnedAchievements(userId)])
        .then(([all, mine]) => setAchievementCounts({ earned: all.filter((a) => mine.has(a.id)).length, total: all.length }))
        .catch(() => setAchievementCounts(null));
      getMyJourney()
        .then(setJourney)
        .catch(() => setJourney(null));
      myPackFuns()
        .then((l) => {
          const now = Date.now();
          const live = l.filter((p) => isLive(p, now)).length;
          const soon = l.filter((p) => !p.settled && new Date(p.startsAt).getTime() > now).length;
          setPackFunDetail(live ? `${live} live now` : soon ? `${soon} coming up` : 'Walk, run or hike together');
        })
        .catch(() => setPackFunDetail(null));
      getMyFasting()
        .then(setFasting)
        .catch(() => setFasting(null));
      getMyMove()
        .then((m) => setMovePts(m ? m.pts : null))
        .catch(() => setMovePts(null));
    }, [user?.id, health]),
  );

  const level = houndScore ? levelProgressForXp(houndScore.xpTotal) : null;
  const healthSource =
    health.platform === 'ios' ? 'Apple Health' : health.platform === 'android' ? 'Health Connect' : health.platformLabel;

  // Connected or not is what people need from this row; on iPhone,
  // HealthKit only says whether it was ever asked (iosProvider.ts).
  const healthDetail =
    health.platform !== 'ios' && health.platform !== 'android'
      ? { text: healthSource, tone: 'plain' as const }
      : healthStatus === 'authorized'
        ? { text: `${healthSource} · Connected`, tone: 'good' as const }
        : healthStatus === 'unavailable'
          ? { text: `${healthSource} · Not available`, tone: 'warn' as const }
          : healthStatus
            ? { text: 'Not connected', tone: 'warn' as const }
            : { text: healthSource, tone: 'plain' as const };

  type Row = {
    label: string;
    Icon: React.ComponentType<any>;
    detail?: string | null;
    tone?: 'plain' | 'good' | 'warn';
    onPress: () => void;
  };
  // On a Journey: where you are on it; else what it is.
  const journeyDetail =
    journey && !journey.finishedAt
      ? `${journey.courseName} · ${Math.min(100, Math.floor((journey.miles / Math.max(0.1, journey.courseMiles)) * 100))}%`
      : 'Walk a famous course';
  const fastingOn = isSupabaseConfigured && fastingPillar(fasting, uses);
  const moveOn = isSupabaseConfigured && movePillar(uses, movePts);
  const fastDetail = fasting?.open
    ? `Fasting now · ${planLabel(fasting.open.goalHours)}`
    : fasting?.startedAny
      ? `${planLabel(fasting.planHours)}${fasting.numbers.streak > 0 ? ` · 🔥 ${fasting.numbers.streak}` : ''}`
      : 'Start your first fast';
  const groups: { title: string; rows: Row[] }[] = [
    {
      // Workouts go with Move when it's shown, as on Today's Your day.
      title: moveOn ? 'Steps' : 'Steps & workouts',
      rows: [
        {
          label: 'Goals',
          Icon: TargetIcon,
          detail: `${goals.length} ${goals.length === 1 ? 'goal' : 'goals'} · Reminders: ${HOUND_LEVELS.find((l) => l.id === houndLevel)?.name ?? ''}`,
          onPress: onOpenGoals,
        },
        { label: 'Stats & records', Icon: ChartLineUpIcon, detail: 'Steps, miles, Move points, bests', onPress: onOpenStats },
        {
          label: 'Journeys',
          Icon: MapTrifoldIcon,
          detail: journeyDetail,
          onPress: journey && !journey.finishedAt ? onOpenJourney : onPickJourney,
        },
        { label: 'Health data', Icon: HeartbeatIcon, detail: healthDetail.text, tone: healthDetail.tone, onPress: onOpenHealthData },
      ],
    },
    ...(fastingOn
      ? [
          {
            title: 'Fasting',
            rows: [
              { label: 'Your fast', Icon: ForkKnifeIcon, detail: fastDetail, onPress: onOpenFasting },
              { label: 'Fasting games board', Icon: RankingIcon, detail: 'Fast Points with friends', onPress: onOpenFastingBoard },
            ],
          },
        ]
      : []),
    ...(moveOn
      ? [
          {
            title: 'Move',
            rows: [
              {
                label: 'Move points',
                Icon: LightningIcon,
                detail: movePts ? `${fmtPts(movePts)} from activities today · workouts, routines & strength` : 'Workouts, routines & strength',
                onPress: onOpenMove,
              },
              { label: 'Log an activity', Icon: PlusCircleIcon, detail: 'Anything you did without a watch', onPress: onOpenMoveLog },
              { label: 'Movement snack', Icon: FootprintsIcon, detail: 'A few minutes of steps, for Bones', onPress: onOpenSnack },
            ],
          },
        ]
      : []),
    {
      title: 'Fun & friends',
      rows: [
        { label: 'Kennel', Icon: DogIcon, detail: 'Your hound, its yard and treats', onPress: onOpenKennel },
        { label: 'Your look', Icon: CoatHangerIcon, detail: 'Avatar frames & icons', onPress: onOpenLocker },
        {
          label: 'Achievements',
          Icon: TrophyIcon,
          detail: achievementCounts ? `${achievementCounts.earned} of ${achievementCounts.total}` : null,
          onPress: onOpenAchievements,
        },
        {
          label: 'Pack Activities',
          Icon: UsersThreeIcon,
          detail: packFunDetail ?? 'Walk, run or hike together',
          tone: packFunDetail?.endsWith('live now') ? 'good' : undefined,
          onPress: onOpenPackFun,
        },
        ...(isSupabaseConfigured && onOpenTeamCode && onOpenRivalry
          ? [
              rivalry
                ? {
                    label: 'Your team',
                    Icon: FlagBannerIcon,
                    detail: `${rivalry.sides.find((x) => x.id === rivalry.my_side)?.name ?? ''} · ${rivalry.name}`,
                    onPress: () => onOpenRivalry(rivalry.id),
                  }
                : { label: 'Join a team', Icon: FlagBannerIcon, detail: 'Got a team code? Your school, club or work', onPress: onOpenTeamCode },
            ]
          : []),
      ],
    },
    {
      title: 'App',
      rows: [
        // Without Move in the list above, the way to log something.
        ...(isSupabaseConfigured && !moveOn
          ? [{ label: 'Log a workout / activity', Icon: PencilSimpleIcon, detail: 'Routines, strength, anything', onPress: onOpenMove }]
          : []),
        { label: 'Settings', Icon: GearSixIcon, detail: 'Profile, notifications, look', onPress: onOpenSettings },
        { label: 'Help', Icon: QuestionIcon, detail: 'How Hound works', onPress: onOpenHelp },
        // Hound's own accounts (Steve, Dec 2026). Instagram's and Facebook's
        // links open their apps when they're installed.
        { label: 'Hound on Instagram', Icon: InstagramLogoIcon, detail: '@movewithhound', onPress: () => void Linking.openURL('https://www.instagram.com/movewithhound/').catch(() => {}) },
        { label: 'Hound on Facebook', Icon: FacebookLogoIcon, detail: 'News, games and videos', onPress: () => void Linking.openURL('https://www.facebook.com/profile.php?id=61597660013474').catch(() => {}) },
      ],
    },
  ];

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <AvatarSheet
        visible={avatarOpen}
        level={level?.level}
        onClose={() => setAvatarOpen(false)}
        onChanged={() => {
          if (user?.id) getMyEquippedCosmetics(user.id).then(setEquipped).catch(() => {});
        }}
        onOpenLocker={onOpenLocker}
        onOpenKennel={onOpenKennel}
      />
      <View style={styles.profileRow}>
        <Pressable onPress={() => setAvatarOpen(true)} accessibilityRole="button" accessibilityLabel="Change your avatar" hitSlop={6}>
          <Avatar
            initials={user?.initials ?? ''}
            tint={colors.accent800}
            size={56}
            fontSize={20}
            frameId={equipped?.frameId}
            backgroundId={equipped?.backgroundId}
            iconId={equipped?.iconId}
            level={level?.level}
          />
          <View style={styles.avatarEdit}>
            <PencilSimpleIcon size={11} color="#fff" weight="bold" />
          </View>
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.h2, { fontSize: 24 }]} numberOfLines={1}>
            {user?.name ?? 'You'}
          </Text>
          {level && (
            <Text style={styles.levelLine}>
              Level {level.level} · <Text style={{ color: rankForLevel(level.level).color }}>{rankForLevel(level.level).name}</Text>
            </Text>
          )}
        </View>
      </View>

      {houndScore && level && (
        <Card style={{ gap: 12 }} elevated={false}>
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>Hound Score</Text>
              <Text style={styles.statValue}>{houndScore.houndScore.toLocaleString()}</Text>
            </View>
            <Pressable
              style={({ pressed }) => [styles.stat, styles.bonesStat, pressed && { opacity: 0.7 }]}
              onPress={() => setBonesOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`${houndScore.bonesBalance} ${currencyName}. How to earn and spend them`}
            >
              <View style={styles.bonesLabel}>
                <Text style={styles.statLabel}>{currencyName}</Text>
                <CaretRightIcon size={11} color={withAlpha(colors.text, 0.55)} />
              </View>
              <View style={styles.bonesValue}>
                <BoneIcon size={16} color={color.accent} weight="fill" />
                <Text style={styles.statValue}>{houndScore.bonesBalance.toLocaleString()}</Text>
              </View>
            </Pressable>
          </View>
          <View style={{ gap: 4 }}>
            <ProgressBar pct={level.pctToNextLevel} fillColor={color.accent} height={5} />
            <Text style={styles.footNote}>
              {level.xpIntoLevel.toLocaleString()} / {(level.xpIntoLevel + level.xpToNextLevel).toLocaleString()} XP to
              level {level.level + 1}
            </Text>
          </View>
        </Card>
      )}

      {groups.map((group) => (
        <Fragment key={group.title}>
          <Text style={styles.groupTitle}>{group.title.toUpperCase()}</Text>
          <Card style={{ paddingVertical: 4 }} elevated={false}>
            {group.rows.map(({ label, Icon, detail, tone, onPress }, i) => (
              <Pressable
                key={label}
                style={({ pressed }) => [styles.row, i > 0 && styles.rowDivider, pressed && { opacity: 0.7 }]}
                onPress={onPress}
                accessibilityRole="button"
              >
                <View style={styles.rowIcon}>
                  <Icon size={18} color={colors.accentActive} />
                </View>
                <Text style={styles.rowLabel}>{label}</Text>
                {detail ? (
                  <Text
                    style={[
                      styles.rowDetail,
                      tone === 'good' && { color: colors.green },
                      tone === 'warn' && { color: colors.amber },
                    ]}
                    numberOfLines={1}
                  >
                    {detail}
                  </Text>
                ) : (
                  <View style={{ flex: 1 }} />
                )}
                <CaretRightIcon size={14} color={withAlpha(colors.text, 0.4)} />
              </Pressable>
            ))}
          </Card>
        </Fragment>
      ))}

      {bonesOpen && houndScore && (
        <BonesSheet
          balance={houndScore.bonesBalance}
          currencyName={currencyName}
          onClose={() => setBonesOpen(false)}
          onOpenKennel={() => {
            setBonesOpen(false);
            onOpenKennel();
          }}
          onOpenLook={() => {
            setBonesOpen(false);
            onOpenLocker();
          }}
        />
      )}
    </ScrollView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 16, paddingBottom: 32 },
    profileRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 4 },
    // The pencil on your avatar: it opens Your avatar.
    avatarEdit: {
      position: 'absolute',
      right: -4,
      top: -4,
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: colors.accent,
      borderWidth: 2,
      borderColor: colors.bg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    levelLine: { fontFamily: font.heading, fontSize: 13.5, color: colors.accentActive },
    statsRow: { flexDirection: 'row', gap: 12 },
    stat: { flex: 1, gap: 2 },
    statLabel: { fontSize: 12, letterSpacing: 0.4, color: withAlpha(colors.text, 0.55) },
    statValue: { fontFamily: font.headingSemibold, fontSize: 24, color: colors.text },
    bonesValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    bonesStat: {
      marginVertical: -6,
      marginHorizontal: -8,
      paddingVertical: 6,
      paddingHorizontal: 8,
      borderRadius: 12,
      backgroundColor: withAlpha(colors.accent, 0.1),
    },
    bonesLabel: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    groupTitle: {
      marginBottom: -8,
      marginLeft: 4,
      fontSize: 12,
      letterSpacing: 1,
      fontFamily: font.headingSemibold,
      color: withAlpha(colors.text, 0.55),
    },
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    rowIcon: {
      width: 30,
      height: 30,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(colors.accent, 0.14),
    },
    rowLabel: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    rowDetail: { flex: 1, textAlign: 'right', fontSize: 13, color: withAlpha(colors.text, 0.55) },
  });
}
