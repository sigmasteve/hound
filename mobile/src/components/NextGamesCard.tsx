import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LockSimpleIcon } from 'phosphor-react-native';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { daysToXp, shareToLevel, type GameLevels } from '../challenges/gameLevels';
import type { ChallengeKind } from '../data/sampleData';

// Under "Pick the game" (and Discover's Start your own): the next level's
// games you can't start yet, how far it is, and the ways on (the Lv1 board
// of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
export function NextGamesCard({
  levels,
  next,
  nameOf,
  showing,
  onHowTo,
  onSeeComing,
}: {
  levels: GameLevels;
  next: { level: number; kinds: ChallengeKind[]; xpToGo: number };
  nameOf: (k: ChallengeKind) => string;
  showing?: boolean;
  onHowTo: () => void;
  onSeeComing: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const n = next.kinds.length;
  const names = next.kinds.slice(0, 4).map(nameOf).join(', ') + (n > 4 ? '…' : '');
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={styles.lock}>
          <LockSimpleIcon size={20} color={colors.accentActive} weight="bold" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.title}>
            {n === 1 ? `${nameOf(next.kinds[0])} at Level ${next.level}` : `${n} more games at Level ${next.level}`}
          </Text>
          {n > 1 && (
            <Text style={styles.sub} numberOfLines={2}>
              {names}
            </Text>
          )}
        </View>
        <Text style={styles.pill}>Lv {next.level}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(shareToLevel(levels.xp, next.level) * 100)}%` }]} />
      </View>
      <View style={styles.row}>
        <Text style={styles.small}>
          Level {levels.level} · {next.xpToGo.toLocaleString()} XP to go
        </Text>
        <Text style={styles.small}>{daysToXp(next.xpToGo)} of goals</Text>
      </View>
      <View style={styles.buttons}>
        <Pressable onPress={onHowTo} style={styles.button} accessibilityRole="button">
          <Text style={styles.buttonText}>How to level up</Text>
        </Pressable>
        <Pressable onPress={onSeeComing} style={styles.button} accessibilityRole="button">
          <Text style={styles.buttonText}>{showing ? 'Hide what’s coming' : 'See what’s coming'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: {
      gap: 10,
      padding: 14,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: withAlpha(colors.accentActive, 0.35),
    },
    top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    lock: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: withAlpha(colors.accentActive, 0.14),
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    sub: { fontSize: 12.5, color: withAlpha(colors.text, 0.6) },
    pill: {
      overflow: 'hidden',
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: withAlpha(colors.accentActive, 0.14),
      color: colors.accentActive,
      fontFamily: font.headingSemibold,
      fontSize: 12,
    },
    track: { height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.1), overflow: 'hidden' },
    fill: { height: 8, borderRadius: 4, backgroundColor: colors.accentActive },
    row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    buttons: { flexDirection: 'row', gap: 8 },
    button: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 9,
      borderRadius: 10,
      backgroundColor: withAlpha(colors.accentActive, 0.12),
    },
    buttonText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.accentActive },
  });
}
