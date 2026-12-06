import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BellSlashIcon, CaretRightIcon, PlayIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { kindIcon, kindShort } from '../data/challengeIcons';
import type { ChallengeKind } from '../data/sampleData';
import type { PendingAction } from '../challenges/pendingActions';
import { ACTION_VERB, isUrgent } from './needsYouActions';

// Your games (Steve, Dec 2026: Today was "overly crowded", the same games in
// Up next and in Challenges; version i of the mock-up's "Your games" row,
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): one card for both. Play your
// turns on top (or the one turn's button, "Bowl · Lanes"), then each
// running challenge once as its game's icon, an orange dot where a turn is
// waiting, and one word under it: your place where Today knows it ("2nd"),
// else the game's short name. Five at most (four and "+N" past that).
// Everything waiting that isn't a game (invites, friend requests, Bone Dig)
// is "+N more" by the title, which opens the Up next sheet.

const ORANGE = '#f08a24';

export interface YourGame {
  id: string;
  kind: ChallengeKind | null;
  name: string;
  place: string | null;
  waiting: boolean;
}

export function YourGamesCard({
  games,
  running,
  turns,
  next,
  muted,
  mutedLabel,
  otherCount,
  onPlay,
  onAct,
  onGame,
  onAll,
  onMore,
  onMute,
  onStart,
}: {
  games: YourGame[];
  // How many challenges are running (the title's count).
  running: number;
  // Games with a turn waiting, and the top turn.
  turns: number;
  next: PendingAction | null;
  // Turns muted for a while (the bell): no button, no dots.
  muted: boolean;
  mutedLabel: string | null;
  otherCount: number;
  onPlay: () => void;
  onAct: (a: PendingAction) => void;
  onGame: (g: YourGame) => void;
  onAll: () => void;
  onMore: () => void;
  onMute?: () => void;
  onStart: () => void;
}) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const urgent = !!next && isUrgent(next.kind);
  const ink = urgent ? '#1b1d29' : mode === 'light' ? '#a8560c' : '#f5a54a';
  const youColor = mode === 'light' ? '#9a5a0a' : '#f0b866';
  const shown = games.length > 5 ? games.slice(0, 4) : games;
  const extra = games.length - shown.length;
  const count = Math.max(running, games.length);

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Pressable onPress={onAll} style={{ flex: 1 }} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Your games, ${count}. Open`}>
          <Text style={styles.label}>{count > 0 ? `Your games · ${count}` : 'Your games'}</Text>
        </Pressable>
        {otherCount > 0 && (
          <Pressable onPress={onMore} style={styles.more} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${otherCount} more waiting. Open`}>
            <Text style={styles.moreText}>+{otherCount} more</Text>
            <CaretRightIcon size={13} color={colors.accentActive} />
          </Pressable>
        )}
        {onMute && turns > 0 && !muted && (
          <Pressable onPress={onMute} hitSlop={10} style={styles.mute} accessibilityRole="button" accessibilityLabel="Mute your turns for a while">
            <BellSlashIcon size={16} color={withAlpha(colors.text, 0.55)} />
          </Pressable>
        )}
      </View>

      {muted && turns > 0 ? (
        <Pressable onPress={onMore} accessibilityRole="button">
          <Text style={styles.mutedText}>
            Turns muted{mutedLabel ? ` · back ${mutedLabel}` : ''}
          </Text>
        </Pressable>
      ) : turns > 1 ? (
        <Pressable
          onPress={onPlay}
          style={({ pressed }) => [styles.play, urgent && styles.solid, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel={`Play your turns: ${turns} games, one after another`}
        >
          <PlayIcon size={16} color={ink} weight="fill" />
          <Text style={[styles.playText, { color: ink }]}>Play your turns ({turns})</Text>
        </Pressable>
      ) : turns === 1 && next ? (
        <Pressable
          onPress={() => onAct(next)}
          style={({ pressed }) => [styles.play, urgent && styles.solid, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel={`${ACTION_VERB[next.kind] ?? 'Play'}: ${next.label}`}
        >
          <PlayIcon size={16} color={ink} weight="fill" />
          <Text style={[styles.playText, { color: ink }]} numberOfLines={1}>
            {ACTION_VERB[next.kind] ?? 'Play'} · {kindShort(next.challengeKind ?? null, next.challengeName)}
          </Text>
        </Pressable>
      ) : null}

      {games.length === 0 ? (
        <Pressable onPress={onStart} accessibilityRole="button">
          <Text style={styles.mutedText}>No games yet. Start one with friends ›</Text>
        </Pressable>
      ) : (
        <View style={styles.icons}>
          {shown.map((g) => {
            const Icon = kindIcon(g.kind);
            return (
              <Pressable
                key={g.id}
                onPress={() => onGame(g)}
                style={styles.cell}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={`${g.name}${g.place ? `, ${g.place}` : ''}${g.waiting ? ', your turn' : ''}`}
              >
                <View style={styles.circle}>
                  <Icon size={21} color={colors.text} weight="bold" />
                  {g.waiting && <View style={[styles.dot, { borderColor: colors.surface }]} />}
                </View>
                <Text style={[styles.word, g.place ? { color: youColor } : null]} numberOfLines={1}>
                  {g.place ?? kindShort(g.kind, g.name)}
                </Text>
              </Pressable>
            );
          })}
          {extra > 0 && (
            <Pressable onPress={onAll} style={styles.cell} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${extra} more games. Open`}>
              <View style={[styles.circle, styles.extra]}>
                <Text style={styles.extraText}>+{extra}</Text>
              </View>
              <Text style={styles.word}>more</Text>
            </Pressable>
          )}
          {/* Fewer than five: keep the icons their size, at the left. */}
          {Array.from({ length: Math.max(0, 5 - shown.length - (extra > 0 ? 1 : 0)) }, (_, i) => (
            <View key={`pad-${i}`} style={styles.cell} />
          ))}
        </View>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 18, backgroundColor: colors.surface, padding: 14, gap: 12 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    label: { fontSize: 12, letterSpacing: 0.7, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6), textTransform: 'uppercase' },
    more: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    moreText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    mute: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.06) },
    play: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 14, backgroundColor: withAlpha(ORANGE, 0.16), paddingHorizontal: 12 },
    solid: { backgroundColor: ORANGE },
    playText: { fontFamily: font.headingSemibold, fontSize: 16 },
    mutedText: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
    icons: { flexDirection: 'row', justifyContent: 'space-between' },
    cell: { width: '19%', alignItems: 'center', gap: 4 },
    circle: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
    dot: { position: 'absolute', top: 0, right: 0, width: 13, height: 13, borderRadius: 7, backgroundColor: ORANGE, borderWidth: 2 },
    extra: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: withAlpha(colors.text, 0.25), backgroundColor: 'transparent' },
    extraText: { fontSize: 14, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.75) },
    word: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
  });
}
