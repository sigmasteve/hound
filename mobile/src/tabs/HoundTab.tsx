import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  BoneIcon,
  CaretRightIcon,
  CheckCircleIcon,
  CoatHangerIcon,
  DogIcon,
  FacebookLogoIcon,
  FlagBannerIcon,
  GearSixIcon,
  InstagramLogoIcon,
  LightbulbIcon,
  LightningIcon,
  PersonSimpleHikeIcon,
  QuestionIcon,
  TargetIcon,
  TimerIcon,
  TrophyIcon,
  GiftIcon,
} from 'phosphor-react-native';
import { Text } from '../components/Text';
import { ProgressBar } from '../components/ProgressBar';
import { BonesSheet } from '../components/BonesSheet';
import { AvatarSheet } from '../dogPhotos/AvatarSheet';
import { YardScene } from '../kennel/YardArt';
import { getYard, type Yard } from '../kennel/yardApi';
import { getKennel, moodLine, type Kennel } from '../kennel/kennelApi';
import { getMyHoundScore, type HoundScore } from '../challenges/scoreApi';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';
import { listAchievements, listEarnedAchievements, visibleAchievements } from '../achievements/achievementsApi';
import { getMyFasting, hoursSince, type MyFasting } from '../fasting/fastingApi';
import { clockText } from '../fasting/fasting';
import { getMyMove } from '../move/moveApi';
import { fmtPts } from '../move/move';
import { houndProgressNow } from '../goals/hound';
import { useGoals } from '../goals/GoalsContext';
import { useMyUses } from '../onboarding/myUses';
import { fastingPillar } from '../home/pillars';
import { useFetchTrailState } from '../fetchTrail/useFetchTrailOpen';
import { useBonePileOpen } from '../bonePile/useBonePileOpen';
import { usePupUpOpen } from '../pupUp/usePupUpOpen';
import { cachedRivalries, myRivalries, type RivalryRow } from '../rivalries/rivalriesApi';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { useAuth } from '../auth/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { useTheme } from '../theme/ThemeContext';
import { color, font, withAlpha, type Palette } from '../theme/tokens';
import { sectionCard } from '../home/sections';
import type { MoveSide, RootStackParamList, TogetherPart } from '../navigation/types';
import { LinkRows } from './LinkRows';
import { tabColor } from './tabColors';
import { getMyPrizes } from '../sponsors/sponsorPrizes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// The Hound tab (You before; Steve, Dec 2026: "You == Hound ... the Hound
// should be central with sections around it ... highlight Levels and Bones
// more and how the other areas tie in"; layout E, You5-You6 on the design
// canvas). Your hound in its yard at the top with its mood, level, XP and
// Bones; then what feeds it today (Goals, Move, Fasting, the Kennel), each
// with where it's done; then more of it (badges, your look, the pack, your
// team) and the app. Tapping the hound opens the Kennel, the level its
// ladder, the Bones how to earn and spend them.
export function HoundTab({
  nav,
  onGoMove,
  onGoTogether,
  onOpenLevel,
}: {
  nav: Nav;
  onGoMove: (side: MoveSide) => void;
  onGoTogether: (part: TogetherPart) => void;
  onOpenLevel: () => void;
}) {
  const { user } = useAuth();
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const currencyName = useCurrencyName();
  const { goals } = useGoals();
  const uses = useMyUses();
  const trailOpen = useFetchTrailState().open;
  const boneOpen = useBonePileOpen();
  const pupOpen = usePupUpOpen();

  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [score, setScore] = useState<HoundScore | null>(null);
  const [fasting, setFasting] = useState<MyFasting | null>(null);
  const [movePts, setMovePts] = useState<number | null>(null);
  const [badges, setBadges] = useState<{ earned: number; total: number } | null>(null);
  // Sponsor prizes you've won (0532): a tile once there's one.
  const [prizes, setPrizes] = useState<{ n: number; waiting: number } | null>(null);
  const [rivalries, setRivalries] = useState<RivalryRow[] | null>(cachedRivalries());
  const [bonesOpen, setBonesOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  // The Kennel's own yard (Steve, Dec 2026: "the Hound is too blank ... add
  // some details from the Kennel, at least the house and look"): its house,
  // what's in it and your hound in its look, drawn by YardScene.
  const [yard, setYard] = useState<Yard | null>(null);
  const [yardW, setYardW] = useState(0);
  // A toy being thrown in the yard holds the page still.
  const [throwing, setThrowing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      if (!isSupabaseConfigured || !user?.id) return;
      const id = user.id;
      getKennel().then(setKennel).catch(() => {});
      getYard().then(setYard).catch(() => {});
      getMyHoundScore(id).then(setScore).catch(() => {});
      getMyFasting().then(setFasting).catch(() => {});
      getMyMove()
        .then((m) => setMovePts(m ? m.pts : null))
        .catch(() => {});
      Promise.all([listAchievements(), listEarnedAchievements(id)])
        .then(([all, mine]) => setBadges({ earned: all.filter((a) => mine.has(a.id)).length, total: visibleAchievements(all, mine).length }))
        .catch(() => {});
      myRivalries().then(setRivalries).catch(() => {});
      getMyPrizes()
        .then((p) => setPrizes(p && p.prizes.length ? { n: p.prizes.length, waiting: p.prizes.filter((x) => x.check).length } : null))
        .catch(() => {});
    }, [user?.id]),
  );
  // A fast's clock moves while the tab is open.
  useEffect(() => {
    if (!fasting?.open) return;
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [fasting?.open]);

  const gold = tabColor('hound', mode);
  const green = tabColor('move', mode);
  const orange = tabColor('fast', mode);
  const name = kennel?.name ?? 'Your hound';
  const xp = score?.xpTotal ?? kennel?.xpTotal ?? 0;
  const level = levelProgressForXp(xp);
  const rank = rankForLevel(level.level);

  // Today's goals as Today scored them: daily ones, else the week's.
  const progress = houndProgressNow();
  const daily = (progress ?? []).filter((p) => p.goal.period === 'day');
  const counted = daily.length > 0 ? daily : (progress ?? []).filter((p) => p.goal.period === 'week');
  const goalsDone = counted.filter((p) => p.done).length;
  const goalsLine =
    counted.length > 0
      ? `${goalsDone} of ${counted.length} ${counted.length === 1 ? 'goal' : 'goals'} today`
      : goals.length > 0
        ? `${goals.length} ${goals.length === 1 ? 'goal' : 'goals'}`
        : 'Set a step goal';
  const goalsHit = counted.length > 0 && goalsDone === counted.length;

  const fastOn = isSupabaseConfigured && fastingPillar(fasting, uses);
  const open = fasting?.open ?? null;
  const fastH = open ? hoursSince(open.startedAt, now) : 0;
  const fastLine = open
    ? `Fasting · ${clockText(fastH)} of ${open.goalHours} h`
    : fasting && fasting.numbers.streak > 0
      ? `🔥 ${fasting.numbers.streak} ${fasting.numbers.streak === 1 ? 'day' : 'days'} in a row`
      : 'Start a fast on your plan';

  const rivalry = (rivalries ?? []).find((r) => r.my_side && r.phase !== 'over') ?? null;

  type Feed = {
    key: string;
    label: string;
    Icon: React.ComponentType<any>;
    tint: string;
    line: string;
    done?: boolean;
    onPress: () => void;
    chips: { label: string; onPress: () => void }[];
  };
  const feeds: Feed[] = [
    {
      key: 'goals',
      label: 'Goals',
      Icon: TargetIcon,
      tint: green,
      line: goalsLine,
      done: goalsHit,
      onPress: () => nav.navigate('Goals'),
      chips: [
        { label: 'Stats', onPress: () => nav.navigate('Stats') },
        { label: 'Journeys', onPress: () => nav.navigate('Journey') },
        { label: 'Health', onPress: () => nav.navigate('HealthData') },
      ],
    },
    {
      key: 'move',
      label: 'Move',
      Icon: LightningIcon,
      tint: green,
      line: movePts ? `${fmtPts(movePts)} Move points from activities today` : 'Walks, rides, workouts, reps',
      done: !!movePts,
      onPress: () => onGoMove('move'),
      chips: [
        { label: 'Record', onPress: () => nav.navigate('Record') },
        { label: 'Log', onPress: () => nav.navigate('Move', { log: true }) },
        { label: 'Snack', onPress: () => nav.navigate('MoveSnack', { source: 'self' }) },
      ],
    },
    ...(fastOn
      ? [
          {
            key: 'fast',
            label: 'Fasting',
            Icon: TimerIcon,
            tint: orange,
            line: fastLine,
            done: !!open && fastH >= open.goalHours,
            onPress: () => onGoMove('fast'),
            chips: [
              { label: 'Your fast', onPress: () => onGoMove('fast') },
              { label: 'Board', onPress: () => nav.navigate('FastingBoard') },
            ],
          },
        ]
      : []),
    {
      key: 'kennel',
      label: 'Kennel',
      Icon: DogIcon,
      tint: gold,
      line: kennel ? moodLine(kennel) : 'Its yard, meals and treats',
      done: kennel?.mood === 'happy',
      onPress: () => nav.navigate('Kennel'),
      chips: [
        { label: 'Yard', onPress: () => nav.navigate('Kennel') },
        ...(trailOpen ? [{ label: 'Fetch Trail', onPress: () => nav.navigate('FetchTrail') }] : []),
        ...(boneOpen ? [{ label: 'Bone Pile', onPress: () => nav.navigate('BonePile') }] : []),
        ...(pupOpen ? [{ label: 'Pup Up', onPress: () => nav.navigate('PupUp') }] : []),
        { label: 'The Daily Sniff', onPress: () => nav.navigate('DailySniff', { from: 'hound' }) },
      ],
    },
  ];

  const tiles: { key: string; label: string; line: string; Icon: React.ComponentType<any>; tint: string; onPress: () => void }[] = [
    { key: 'badges', label: 'Badges', line: badges ? `${badges.earned} of ${badges.total}` : 'What you’ve earned', Icon: TrophyIcon, tint: tabColor('games', mode), onPress: () => nav.navigate('Achievements') },
    ...(prizes
      ? [
          {
            key: 'prizes',
            label: 'Your prizes',
            line: prizes.waiting ? 'Get your code' : `${prizes.n} won`,
            Icon: GiftIcon,
            tint: gold,
            onPress: () => nav.navigate('YourPrizes'),
          },
        ]
      : []),
    { key: 'look', label: 'Your look', line: 'Avatar, frames, icons', Icon: CoatHangerIcon, tint: gold, onPress: () => setAvatarOpen(true) },
    { key: 'pack', label: 'Meet ups', line: 'Walk, run or hike together, live', Icon: PersonSimpleHikeIcon, tint: tabColor('together', mode), onPress: () => onGoTogether('meetups') },
    rivalry
      ? {
          key: 'team',
          label: 'Your team',
          line: rivalry.sides.find((x) => x.id === rivalry.my_side)?.name ?? rivalry.name,
          Icon: FlagBannerIcon,
          tint: tabColor('together', mode),
          onPress: () => nav.navigate('Rivalry', { rivalryId: rivalry.id }),
        }
      : { key: 'team', label: 'Join a team', line: 'Got a team code?', Icon: FlagBannerIcon, tint: tabColor('together', mode), onPress: () => nav.navigate('TeamCode') },
  ];

  return (
    <ScrollView contentContainerStyle={styles.container} scrollEnabled={!throwing}>
      <AvatarSheet
        visible={avatarOpen}
        level={level.level}
        onClose={() => setAvatarOpen(false)}
        onOpenLocker={() => nav.navigate('Locker')}
        onOpenKennel={() => nav.navigate('Kennel')}
      />

      {/* Your hound in its yard. */}
      <View style={[styles.hero, sectionCard('hound', colors, mode)]}>
        <View style={styles.yard} onLayout={(e) => setYardW(Math.round(e.nativeEvent.layout.width))}>
          {kennel && yard && yardW > 0 ? (
            <YardScene
              yard={yard}
              width={yardW}
              onGesture={setThrowing}
              lines={[moodLine(kennel)]}
              hound={{
                name: kennel.name,
                rank: rank.id,
                mood: kennel.mood,
                neckId: kennel.neckId,
                headId: kennel.headId,
                faceId: kennel.faceId,
                coatId: kennel.coatId,
                breedId: kennel.breedId,
                bodyId: kennel.bodyId,
                feetId: kennel.feetId,
                ears: kennel.ears,
                tail: kennel.tail,
                markings: kennel.markings,
              }}
            />
          ) : (
            <View style={{ height: yardW * 0.75 || 200, backgroundColor: withAlpha(green, 0.18) }} />
          )}
        </View>
        <View style={styles.nameRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <Pressable onPress={() => nav.navigate('Kennel')} hitSlop={6} accessibilityRole="button">
              <Text style={[styles.tapLine, { color: gold }]}>Tap {kennel ? kennel.name : 'your hound'} ›</Text>
            </Pressable>
          </View>
          <Pressable
            onPress={() => setBonesOpen(true)}
            style={({ pressed }) => [styles.bones, { borderColor: withAlpha(gold, 0.5) }, pressed && { opacity: 0.75 }]}
            accessibilityRole="button"
            accessibilityLabel={`${score?.bonesBalance ?? 0} ${currencyName}. How to earn and spend them`}
          >
            <BoneIcon size={18} color={color.accent} weight="fill" />
            <Text style={styles.bonesText}>{(score?.bonesBalance ?? 0).toLocaleString()}</Text>
            <CaretRightIcon size={12} color={withAlpha(colors.text, 0.5)} />
          </Pressable>
        </View>
        <Pressable onPress={onOpenLevel} style={({ pressed }) => [{ gap: 5 }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={`Level ${level.level}, ${rank.name}. The ladder`}>
          <View style={styles.levelRow}>
            <Text style={styles.levelText}>
              Level {level.level} · <Text style={{ color: rank.color }}>{rank.name}</Text>
            </Text>
            <Text style={styles.xpText}>
              {level.xpIntoLevel.toLocaleString()} / {(level.xpIntoLevel + level.xpToNextLevel).toLocaleString()} XP
            </Text>
          </View>
          <ProgressBar pct={level.pctToNextLevel} fillColor={gold} height={7} />
          {score ? <Text style={styles.scoreText}>Hound Score {score.houndScore.toLocaleString()}</Text> : null}
        </Pressable>
      </View>

      {/* What feeds it today. */}
      <View style={{ gap: 6 }}>
        <Text style={styles.groupTitle}>WHAT FEEDS {name.toUpperCase()} TODAY</Text>
        <View style={styles.card}>
          {feeds.map((f, i) => (
            <View key={f.key} style={[styles.feed, i > 0 && styles.divider]}>
              <Pressable onPress={f.onPress} style={({ pressed }) => [styles.feedTop, pressed && { opacity: 0.75 }]} accessibilityRole="button" accessibilityLabel={`${f.label}. ${f.line}`}>
                <View style={[styles.feedIcon, { backgroundColor: withAlpha(f.tint, 0.16) }]}>
                  <f.Icon size={19} color={f.tint} weight="bold" />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.feedLabel}>{f.label}</Text>
                  <Text style={styles.feedLine} numberOfLines={2}>
                    {f.line}
                  </Text>
                </View>
                {f.done ? <CheckCircleIcon size={20} color={f.tint} weight="fill" /> : <CaretRightIcon size={14} color={withAlpha(colors.text, 0.4)} />}
              </Pressable>
              <View style={styles.chips}>
                {f.chips.map((c) => (
                  <Pressable
                    key={c.label}
                    onPress={c.onPress}
                    style={({ pressed }) => [styles.chip, { borderColor: withAlpha(f.tint, 0.4) }, pressed && { opacity: 0.7 }]}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.chipText, { color: f.tint }]}>{c.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </View>
        <Text style={styles.foot}>Goals, Move and fasts grow {kennel ? kennel.name : 'your hound'}’s XP. {currencyName} buy its meals, treats and looks.</Text>
      </View>

      {/* More of it. */}
      <View style={{ gap: 6 }}>
        <Text style={styles.groupTitle}>MORE OF {name.toUpperCase()}</Text>
        <View style={styles.tiles}>
          {tiles.map((t) => (
            <Pressable key={t.key} onPress={t.onPress} style={({ pressed }) => [styles.tile, pressed && { opacity: 0.75 }]} accessibilityRole="button" accessibilityLabel={`${t.label}. ${t.line}`}>
              <View style={[styles.feedIcon, { backgroundColor: withAlpha(t.tint, 0.16) }]}>
                <t.Icon size={19} color={t.tint} weight="bold" />
              </View>
              <Text style={styles.feedLabel} numberOfLines={1}>
                {t.label}
              </Text>
              <Text style={styles.feedLine} numberOfLines={1}>
                {t.line}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <LinkRows
        title="App"
        tint={withAlpha(colors.text, 0.7)}
        rows={[
          { label: 'Settings', Icon: GearSixIcon, detail: 'Profile, notifications, look', onPress: () => nav.navigate('Settings') },
          { label: 'Help', Icon: QuestionIcon, detail: 'How Hound works', onPress: () => nav.navigate('Help') },
          // Ideas for Hound (0438): suggest and heart what to build next.
          { label: 'Ideas for Hound', Icon: LightbulbIcon, detail: 'Suggest and vote on what we build next', onPress: () => nav.navigate('Ideas') },
          // Hound's own accounts (Steve, Dec 2026).
          { label: 'Hound on Instagram', Icon: InstagramLogoIcon, detail: '@movewithhound', onPress: () => void Linking.openURL('https://www.instagram.com/movewithhound/').catch(() => {}) },
          { label: 'Hound on Facebook', Icon: FacebookLogoIcon, detail: 'News, games and videos', onPress: () => void Linking.openURL('https://www.facebook.com/profile.php?id=61597660013474').catch(() => {}) },
        ]}
      />

      {bonesOpen && (
        <BonesSheet
          balance={score?.bonesBalance ?? 0}
          currencyName={currencyName}
          onClose={() => setBonesOpen(false)}
          onOpenKennel={() => {
            setBonesOpen(false);
            nav.navigate('Kennel');
          }}
          onOpenLook={() => {
            setBonesOpen(false);
            nav.navigate('Locker');
          }}
        />
      )}
    </ScrollView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 18, paddingBottom: 32 },
    hero: { borderRadius: 20, padding: 14, gap: 12 },
    yard: { borderRadius: 16, overflow: 'hidden' },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    name: { fontFamily: font.headingSemibold, fontSize: 26, color: colors.text },
    tapLine: { fontFamily: font.heading, fontSize: 13 },
    bones: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: colors.bg },
    bonesText: { fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    levelRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
    levelText: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    xpText: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    scoreText: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    groupTitle: { marginLeft: 4, fontSize: 12, letterSpacing: 1, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    card: { borderRadius: 16, backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 4 },
    feed: { paddingVertical: 12, gap: 8 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    feedTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    feedIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    feedLabel: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    feedLine: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingLeft: 46 },
    chip: { borderWidth: 1, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
    chipText: { fontFamily: font.heading, fontSize: 12.5 },
    foot: { marginHorizontal: 4, fontSize: 12, color: withAlpha(colors.text, 0.5) },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    tile: { flexBasis: '47%', flexGrow: 1, borderRadius: 16, backgroundColor: colors.surface, padding: 12, gap: 6 },
  });
}
