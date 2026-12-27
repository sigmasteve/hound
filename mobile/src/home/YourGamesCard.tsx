import React, { useMemo, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { BellSlashIcon, CaretRightIcon, NewspaperIcon, PlayIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { kindIcon, kindShort } from '../data/challengeIcons';
import type { ChallengeKind } from '../data/sampleData';
import type { PendingAction } from '../challenges/pendingActions';
import { ACTION_VERB, isUrgent } from './needsYouActions';
import { firstName } from './todayGames';
import type { TourRect } from './TodayTour';
import { SectionHead, SectionLabel, sectionCard } from './sections';

// Your games (Steve, Dec 2026: Today was "overly crowded", the same games in
// Up next and in Challenges; version i of the mock-up's "Your games" row,
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): one card for both. Play your
// turns on top (or the one turn's button, "Bowl · Lanes"), then each
// running challenge once as its game's icon, an orange dot where a turn is
// waiting, and one word under it: your place where Today knows it ("2nd"),
// else the game's short name. Since 0356 (Steve, Dec 2026: four Pinballs
// looked the same; option A of the mock-up row "Your games on Today"): a
// game of two shows who you play, their initial on the icon and their first
// name under it; the row scrolls to every game instead of "+N"; and holding
// one opens its menu (option D: pin, hide from Today, quiet, play).
// Everything waiting that isn't a game (invites, friend requests, Bone Dig)
// is "+N more" by the title, which opens the Up next sheet.

const ORANGE = '#f08a24';

export interface YourGame {
  id: string;
  kind: ChallengeKind | null;
  name: string;
  place: string | null;
  waiting: boolean;
  // A game of two: the other player (0356).
  vs?: { name: string; initials: string } | null;
  pinned?: boolean;
}

export type GamesPart = 'gamesRow' | 'gamesFirst' | 'gamesHead';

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
  onHold,
  onMark,
  open = true,
  onToggle,
  paper,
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
  // Hold a game: its menu (0356).
  onHold?: (g: YourGame) => void;
  // Where the parts What's new points at are, in the card's own numbers.
  onMark?: (part: GamesPart, r: TourRect) => void;
  // Opened and closed by its label on Today (sectionOpen.ts); the count beside
  // it opens the list (unpin, hide, drag).
  open?: boolean;
  onToggle?: () => void;
  // The Daily Sniff (0455): first in the row while today's paper is unread,
  // gone once it's read (Classic's twin of the yard's newspaper).
  paper?: { onOpen: () => void; bonus?: boolean } | null;
}) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // A games section (home/sections.tsx): purple; orange stays for Play.
  const tint = sectionCard('games', colors, mode);
  const ring = tint.backgroundColor as string;
  const urgent = !!next && isUrgent(next.kind);
  const ink = urgent ? '#1b1d29' : mode === 'light' ? '#a8560c' : '#f5a54a';
  const youColor = mode === 'light' ? '#9a5a0a' : '#f0b866';
  const count = Math.max(running, games.length);
  // The row's place in the card, for its first icon's.
  // (A row's children lay out before it does, so the first icon is
  // reported again once the row's place is known.)
  const rowAt = useRef<{ x: number; y: number } | null>(null);
  const firstAt = useRef<TourRect | null>(null);
  const sendFirst = () => {
    const f = firstAt.current;
    const r = rowAt.current;
    if (f && r) onMark?.('gamesFirst', { x: r.x + f.x, y: r.y + f.y, w: f.w, h: f.h });
  };
  const mark = (part: GamesPart) => (e: LayoutChangeEvent) => {
    const { x, y, width, height } = e.nativeEvent.layout;
    if (part === 'gamesFirst') {
      firstAt.current = { x, y, w: width, h: height };
      sendFirst();
      return;
    }
    onMark?.(part, { x, y, w: width, h: height });
    if (part === 'gamesRow') {
      rowAt.current = { x, y };
      sendFirst();
    }
  };

  // Closed: the label and what's waiting, a slim bar.
  const waitingLine = !muted && turns > 0 ? `${turns} ${turns === 1 ? 'turn' : 'turns'} waiting` : count > 0 ? `${count} ${count === 1 ? 'game' : 'games'}` : null;
  if (onToggle && !open)
    return (
      <View style={[styles.card, styles.slim, tint]} onLayout={mark('gamesHead')}>
        <SectionHead
          kind="games"
          text="Your games"
          open={false}
          onToggle={onToggle}
          summary={waitingLine}
          summaryColor={!muted && turns > 0 ? (mode === 'light' ? '#a8560c' : '#f5a54a') : undefined}
        />
      </View>
    );
  const countLink =
    count > 0 ? (
      <Pressable onPress={onAll} hitSlop={8} style={styles.more} accessibilityRole="button" accessibilityLabel={`All ${count} of your games: unpin, hide or reorder`}>
        <Text style={styles.moreText}>{count}</Text>
        <CaretRightIcon size={13} color={colors.accentActive} />
      </Pressable>
    ) : null;

  return (
    <View style={[styles.card, tint]}>
      <View style={styles.head} onLayout={mark('gamesHead')}>
        {onToggle ? (
          <View style={{ flex: 1 }}>
            <SectionHead kind="games" text="Your games" open onToggle={onToggle} right={countLink} />
          </View>
        ) : (
          <Pressable onPress={onAll} style={{ flex: 1 }} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Your games, ${count}. Open`}>
            <SectionLabel kind="games" text={count > 0 ? `Your games · ${count}` : 'Your games'} />
          </Pressable>
        )}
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

      {games.length === 0 && !paper ? (
        <Pressable onPress={onStart} accessibilityRole="button">
          <Text style={styles.mutedText}>No games yet. Start one with friends ›</Text>
        </Pressable>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          onLayout={mark('gamesRow')}
          contentContainerStyle={styles.icons}
          // Inside Today's own scroll: a sideways swipe is this row's.
          nestedScrollEnabled
        >
          {paper ? (
            <Pressable
              key="daily-sniff"
              onPress={paper.onOpen}
              style={styles.cell}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={paper.bonus ? "Daily trivia, The Daily Sniff: your Bonus 5 is open" : "Daily trivia, The Daily Sniff: today's 10 questions"}
            >
              <View style={styles.circle}>
                <NewspaperIcon size={21} color={colors.text} weight="bold" />
                <View style={[styles.dot, { borderColor: ring }]} />
              </View>
              <Text style={styles.word} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {paper.bonus ? 'Bonus 5' : 'Trivia'}
              </Text>
            </Pressable>
          ) : null}
          {games.map((g, i) => {
            const Icon = kindIcon(g.kind);
            const word = g.vs ? firstName(g.vs.name) : g.place ?? kindShort(g.kind, g.name);
            return (
              <Pressable
                key={g.id}
                onPress={() => onGame(g)}
                onLongPress={onHold ? () => onHold(g) : undefined}
                delayLongPress={350}
                onLayout={i === 0 ? mark('gamesFirst') : undefined}
                style={styles.cell}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={`${g.name}${g.vs ? `, with ${g.vs.name}` : ''}${g.place ? `, ${g.place}` : ''}${g.waiting ? ', your turn' : ''}`}
                accessibilityHint={onHold ? 'Hold for pin, hide and quiet' : undefined}
              >
                <View style={[styles.circle, g.pinned && { borderWidth: 2, borderColor: colors.accent }]}>
                  <Icon size={21} color={colors.text} weight="bold" />
                  {g.waiting && <View style={[styles.dot, { borderColor: ring }]} />}
                  {g.vs && (
                    <View style={[styles.face, { borderColor: ring }]}>
                      <Text style={styles.faceText}>{(g.vs.initials || g.vs.name).slice(0, 1).toUpperCase()}</Text>
                    </View>
                  )}
                </View>
                {/* Long names shrink to fit rather than cut ("Putt-P…"). */}
                <Text style={[styles.word, !g.vs && g.place ? { color: youColor } : null]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {word}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    card: { borderRadius: 18, backgroundColor: colors.surface, padding: 14, gap: 12 },
    slim: { paddingVertical: 12 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    more: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    moreText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.accentActive },
    mute: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.06) },
    play: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 14, backgroundColor: withAlpha(ORANGE, 0.16), paddingHorizontal: 12 },
    solid: { backgroundColor: ORANGE },
    playText: { fontFamily: font.headingSemibold, fontSize: 16 },
    mutedText: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
    // Five and a half on a phone, so the last one peeking says it scrolls.
    icons: { flexDirection: 'row', gap: 2 },
    cell: { width: 58, alignItems: 'center', gap: 4 },
    circle: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
    dot: { position: 'absolute', top: 0, right: 0, width: 13, height: 13, borderRadius: 7, backgroundColor: ORANGE, borderWidth: 2 },
    face: { position: 'absolute', bottom: -3, left: -4, width: 20, height: 20, borderRadius: 10, borderWidth: 2, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    faceText: { fontSize: 10, fontFamily: font.headingSemibold, color: '#ffffff' },
    word: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.text },
  });
}
