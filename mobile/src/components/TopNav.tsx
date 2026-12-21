import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HoundLockup } from '../brand/HoundLockup';
import { Animated, AppState, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BoneIcon, BuildingsIcon, ShieldCheckIcon } from 'phosphor-react-native';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';
import { useAuth } from '../auth/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { getMyHoundScore } from '../challenges/scoreApi';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';
import { onBonesChanged } from '../bones/bonesChanged';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { PawFlame } from '../houndStreak/PawFlame';
import { HoundStreakSheet, type StreakGo } from '../houndStreak/HoundStreakSheet';
import { onOpenStreakSheet, useHoundStreak } from '../houndStreak/useHoundStreak';

// 980, 1,240, then 12.4k so the chip stays small.
function shortCount(n: number): string {
  if (n < 10_000) return n.toLocaleString('en-US');
  return `${(Math.floor(n / 100) / 10).toLocaleString('en-US')}k`;
}

// The slim bar above every tab: the Hound mark (tap it to go to Today),
// and the two management icons for the people who have something to
// manage. Everything else
// that used to live up here (Help, Locker, your name for Settings) is on
// the You tab, and the tabs themselves are at the bottom (TabBar). Your
// level and rank sit up here too, on every tab (tap for your hound's
// ladder: what each level brings, with the Kennel a button away), and
// your Bones balance, which pops when it
// goes up (tap for the Locker). With the
// management icons there too, the "Hound" name gives them the room.
// Level and Bones are one chip, two taps (Steve, Dec 2026, Today
// cleaner): "Lv 14" in the rank's colour, then the bone and the count;
// the rank's name is on the ladder it opens.
export function TopNav({
  tab,
  onHome,
  onOpenLevel,
  onOpenBones,
  onAdmin,
  onOrgManagement,
  onStreakGo,
}: {
  // Re-reads your level whenever the tab changes, so a level-up shows.
  tab: string;
  onHome: () => void;
  onOpenLevel: () => void;
  onOpenBones: () => void;
  onAdmin: () => void;
  // Passed the caller's own org id when they're only an org admin (not a
  // platform admin) — MainScreen uses that to skip straight to
  // OrgDetailScreen for their one org. Omitted (undefined) for a
  // platform admin, who lands on the OrgManagementScreen hub instead.
  onOrgManagement: (organizationId?: string) => void;
  // The Hound streak's sheet sends you to keep today: a walk, a game, a fast.
  onStreakGo: (to: StreakGo) => void;
}) {
  const { user } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const canManageOrgs = !!user?.isAdmin || user?.orgRole === 'admin';
  const currencyName = useCurrencyName();
  const [xpTotal, setXpTotal] = useState<number | null>(null);
  const [bones, setBones] = useState<number | null>(null);
  const lastBones = useRef<number | null>(null);
  const pop = useRef(new Animated.Value(0)).current;
  // The Hound streak (0458): the third part of the chip, on every tab.
  const { streak } = useHoundStreak(user?.id);
  const [streakSheet, setStreakSheet] = useState<'streak' | 'freeze' | null>(null);
  useEffect(() => onOpenStreakSheet(() => setStreakSheet('streak')), []);
  const showStreak = !!streak?.enabled;
  // Evening and today not kept: the chip turns orange (HS2).
  const hot = !!streak?.atRisk && new Date().getHours() >= (streak?.riskHour ?? 18);

  const refreshLevel = useCallback(() => {
    if (!isSupabaseConfigured || !user?.id) return;
    getMyHoundScore(user.id)
      .then((s) => {
        setXpTotal(s.xpTotal);
        setBones(s.bonesBalance);
      })
      .catch(() => {
        // The bar just goes without it.
      });
  }, [user?.id]);

  useEffect(() => onBonesChanged(refreshLevel), [refreshLevel]);

  // A little pop when the balance goes up (not on first load).
  useEffect(() => {
    if (bones !== null && lastBones.current !== null && bones > lastBones.current) {
      pop.setValue(0);
      Animated.sequence([
        Animated.timing(pop, { toValue: 1, duration: 160, useNativeDriver: true }),
        Animated.spring(pop, { toValue: 0, friction: 4, tension: 120, useNativeDriver: true }),
      ]).start();
    }
    lastBones.current = bones;
  }, [bones, pop]);

  useEffect(refreshLevel, [refreshLevel, tab]);
  useFocusEffect(refreshLevel);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshLevel();
    });
    return () => sub.remove();
  }, [refreshLevel]);

  const level = xpTotal === null ? null : levelProgressForXp(xpTotal).level;
  const rank = level === null ? null : rankForLevel(level);

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.brandRow}>
        <Pressable
          style={({ pressed }) => [styles.brandLink, pressed && { opacity: 0.7 }]}
          onPress={onHome}
          hitSlop={6}
          accessibilityRole="link"
          accessibilityLabel="Hound, go to Today"
        >
          <HoundLockup height={32} />
        </Pressable>
        <View style={styles.pushRight} />
        {((level !== null && rank) || bones !== null) && (
          <View style={styles.chip}>
            {level !== null && rank && (
              <Pressable
                style={({ pressed }) => [styles.chipPart, pressed && { opacity: 0.6 }]}
                onPress={onOpenLevel}
                hitSlop={{ top: 6, bottom: 6, left: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`Level ${level}, ${rank.name}. See what's next`}
              >
                <Text style={[styles.levelNumber, { color: rank.color }]}>Lv {level}</Text>
              </Pressable>
            )}
            {level !== null && rank && bones !== null && <View style={styles.chipLine} />}
            {bones !== null && (
              <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) }] }}>
                <Pressable
                  style={({ pressed }) => [styles.chipPart, pressed && { opacity: 0.6 }]}
                  onPress={onOpenBones}
                  hitSlop={{ top: 6, bottom: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel={`${bones} ${currencyName}. Open Your look`}
                >
                  <BoneIcon size={15} color={colors.amber} weight="fill" />
                  <Text style={styles.bonesCount}>{shortCount(bones)}</Text>
                </Pressable>
              </Animated.View>
            )}
            {showStreak && streak && (
              <>
                <View style={styles.chipLine} />
                <Pressable
                  style={({ pressed }) => [styles.chipPart, styles.streakPart, hot && styles.streakHot, pressed && { opacity: 0.6 }]}
                  onPress={() => setStreakSheet('streak')}
                  hitSlop={{ top: 6, bottom: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Hound streak, ${streak.streak} ${streak.streak === 1 ? 'day' : 'days'}${streak.keptToday ? ', kept today' : ', not kept yet today'}`}
                >
                  <PawFlame size={17} solid={streak.keptToday} ink={colors.surface} />
                  <Text style={[styles.bonesCount, { color: '#ffb067' }]}>{streak.streak}</Text>
                </Pressable>
              </>
            )}
          </View>
        )}
        {canManageOrgs && (
          <Pressable
            style={styles.iconButton}
            onPress={() => onOrgManagement(user?.isAdmin ? undefined : user?.organizationId ?? undefined)}
            accessibilityLabel="Organizations"
          >
            <BuildingsIcon size={16} color={colors.accent} />
          </Pressable>
        )}
        {user?.isAdmin && (
          <Pressable style={styles.iconButton} onPress={onAdmin} accessibilityLabel="Admin">
            <ShieldCheckIcon size={16} color={colors.accent} />
          </Pressable>
        )}
      </View>
      {streakSheet && streak?.enabled && (
        <HoundStreakSheet s={streak} startOnFreeze={streakSheet === 'freeze'} onClose={() => setStreakSheet(null)} onGo={onStreakGo} />
      )}
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    safe: {
      backgroundColor: withAlpha(colors.bg, 0.96),
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.divider,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 8,
      minHeight: 48,
    },
    // The mark and name together, as one tap target, gapped like the row.
    brandLink: { flexDirection: 'row', alignItems: 'center', gap: 9 },
    pushRight: { flex: 1 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 32,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.divider,
      backgroundColor: colors.surface,
    },
    chipPart: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 11 },
    // A little tighter, so three parts and an admin's icons fit a phone.
    streakPart: { paddingHorizontal: 9, gap: 3, borderTopRightRadius: 16, borderBottomRightRadius: 16 },
    streakHot: { backgroundColor: 'rgba(255,138,61,0.16)' },
    chipLine: { width: StyleSheet.hairlineWidth * 2, height: 14, backgroundColor: colors.divider },
    levelNumber: { fontFamily: font.headingSemibold, fontSize: 13.5 },
    bonesCount: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    iconButton: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.divider,
    },
  });
}
