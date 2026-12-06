import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BellRingingIcon, BellSlashIcon, CaretRightIcon, PlayIcon, TimerIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { CHALLENGE_KIND_ICON, DEFAULT_CHALLENGE_ICON, kindIcon, kindShort } from '../data/challengeIcons';
import type { PendingAction } from '../challenges/pendingActions';
import { Tile } from './TodayTiles';
import { ACTION_VERB, actionLine, isLiveClock, isUrgent } from './needsYouActions';

// Today's Up next (the streamlining, Steve Nov 2026; it was Needs you):
// the one most urgent turn, with its button that opens the game's own
// screen, live-clock games first. With two or more games waiting, "Play
// your turns" opens each one after another. Everything else (invites,
// friend requests, Bone Dig...) folds into "+N more", which opens the
// sheet. With only those waiting, their first lines show without buttons.
//
// Cleaner (Steve, Dec 2026): one count ("Up next · 3 waiting", no badge)
// and, with two or more games, one Play: "Play your turns" is the big
// button, the first game named under it.
//
// Calmer (Steve, Dec 2026: "The borders around whats next, and the colors
// makes it too prominent on the screen"): a plain card like the others, no
// orange ring, and a soft orange button; it's solid orange only when the
// top turn is on a live clock or goes away tonight (isUrgent).

const ORANGE = '#f08a24';

export function UpNextTile({
  count,
  next,
  turns,
  lines,
  more,
  onAct,
  onPlay,
  onOpen,
  onMute,
  games = [],
}: {
  // The games waiting, in order (Play your turns' queue): an icon and a
  // short name each under the button (Steve, Dec 2026: "Trim UP NEXT").
  games?: { kind: PendingAction['challengeKind']; name: string; live: boolean }[];
  // Everything waiting, for the badge.
  count: number;
  // The top turn, or null when no game is waiting (or they're quieted).
  next: PendingAction | null;
  // Games waiting (one turn each), for Play your turns.
  turns: number;
  // Other things waiting, shown (without a button) when no game is.
  lines: string[];
  // "+3 more: an invite, a friend request, Bone Dig", or null.
  more: string | null;
  onAct: (a: PendingAction) => void;
  onPlay: () => void;
  onOpen: () => void;
  // Mute it for a while (Steve, Nov 2026): the tile shrinks to the small one.
  onMute?: () => void;
}) {
  const { colors, mode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const Icon = next ? (next.challengeKind && CHALLENGE_KIND_ICON[next.challengeKind]) || DEFAULT_CHALLENGE_ICON : null;
  const urgent = !!next && isUrgent(next.kind);
  // Readable orange on the soft fill: deeper on Light, lighter on Dark.
  const ink = urgent ? '#1b1d29' : mode === 'light' ? '#a8560c' : '#f5a54a';
  return (
    <View>
      <Tile
        label={count > 0 ? `Up next · ${count} waiting` : 'Up next'}
        wide
        holdsButtons
        onPress={onOpen}
        accessibilityLabel={`Up next, ${count} waiting. Open`}
        accessory={
          onMute ? (
            <Pressable
              onPress={onMute}
              hitSlop={10}
              style={({ pressed }) => [styles.mute, pressed && { opacity: 0.6 }]}
              accessibilityRole="button"
              accessibilityLabel="Mute Up next for a while"
            >
              <BellSlashIcon size={18} color={withAlpha(colors.text, 0.55)} />
            </Pressable>
          ) : undefined
        }
      >
        {next && turns > 1 && (
          <>
            <Pressable
              onPress={onPlay}
              hitSlop={4}
              style={({ pressed }) => [styles.playBig, urgent && styles.solid, pressed && { opacity: 0.8 }]}
              accessibilityRole="button"
              accessibilityLabel={`Play your turns: ${turns} games, one after another, starting with ${next.challengeName}`}
            >
              <PlayIcon size={16} color={ink} weight="fill" />
              <Text style={[styles.playBigText, { color: ink }]}>Play your turns ({turns})</Text>
            </Pressable>
            <View style={styles.firstRow}>
              {/* The games, as icons with short names (the sheet has the rest). */}
              <Pressable onPress={onOpen} style={styles.chips} accessibilityRole="button" accessibilityLabel={`Waiting: ${games.map((g) => g.name).join(', ')}`}>
                {games.slice(0, 3).map((g, i) => {
                  const GameIcon = kindIcon(g.kind);
                  return (
                    <View key={`${g.name}-${i}`} style={styles.chip}>
                      <View style={[styles.chipIcon, i === 0 && styles.chipFirst]}>
                        <GameIcon size={14} color={i === 0 ? '#1b1d29' : colors.text} weight="bold" />
                      </View>
                      <Text style={styles.chipText} numberOfLines={1}>
                        {g.live ? '⏱ ' : ''}
                        {kindShort(g.kind, g.name)}
                      </Text>
                    </View>
                  );
                })}
                {games.length > 3 && <Text style={styles.chipText}>+{games.length - 3}</Text>}
              </Pressable>
              {more && (
                <Pressable onPress={onOpen} style={styles.moreShort} accessibilityRole="button" accessibilityLabel={more} hitSlop={8}>
                  <Text style={styles.moreText}>{more.replace(/:.*$/, '')}</Text>
                  <CaretRightIcon size={15} color={colors.accentActive} />
                </Pressable>
              )}
            </View>
          </>
        )}
        {next && Icon && turns <= 1 && (
          <View style={styles.row}>
            <View style={styles.icon}>
              <Icon size={20} color="#1b1d29" weight="bold" />
            </View>
            <Pressable onPress={onOpen} style={{ flex: 1, minWidth: 0 }}>
              <View style={styles.subRow}>
                <Text style={[styles.title, { flexShrink: 1 }]} numberOfLines={1}>
                  {next.challengeName}
                </Text>
                {isLiveClock(next.kind) && (
                  <View style={styles.clock}>
                    <TimerIcon size={11} color={ORANGE} weight="bold" />
                    <Text style={styles.clockText}>On the clock</Text>
                  </View>
                )}
              </View>
              <Text style={styles.sub} numberOfLines={1}>
                {actionLine(next)}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => onAct(next)}
              hitSlop={4}
              style={({ pressed }) => [styles.act, urgent && styles.solid, pressed && { opacity: 0.75 }]}
              accessibilityRole="button"
              accessibilityLabel={`${ACTION_VERB[next.kind]}: ${next.label}`}
            >
              <Text style={[styles.actText, { color: ink }]}>{ACTION_VERB[next.kind]}</Text>
            </Pressable>
          </View>
        )}
        {!next &&
          lines.map((l, i) => (
            <Pressable key={`line-${i}`} onPress={onOpen} style={[styles.row, i > 0 && styles.divider]}>
              <View style={[styles.icon, styles.iconQuiet]}>
                <BellRingingIcon size={18} color={colors.text} weight="fill" />
              </View>
              <Text style={[styles.title, { flex: 1 }]} numberOfLines={2}>
                {l}
              </Text>
            </Pressable>
          ))}
        {turns <= 1 && more && (
          <View style={[styles.foot, styles.divider]}>
            <Pressable onPress={onOpen} style={styles.more} accessibilityRole="button" hitSlop={6}>
              <Text style={styles.moreText} numberOfLines={2}>
                {more}
              </Text>
              <CaretRightIcon size={16} color={colors.accentActive} />
            </Pressable>
          </View>
        )}
      </Tile>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    mute: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.06) },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.14) },
    icon: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#f0c24a', alignItems: 'center', justifyContent: 'center' },
    iconQuiet: { backgroundColor: withAlpha(colors.text, 0.08) },
    title: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.text },
    sub: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.65) },
    act: { minWidth: 72, minHeight: 44, borderRadius: 12, paddingHorizontal: 12, backgroundColor: withAlpha(ORANGE, 0.16), alignItems: 'center', justifyContent: 'center' },
    // Solid only for a live clock or a turn that goes away tonight.
    solid: { backgroundColor: ORANGE },
    actText: { fontFamily: font.headingSemibold, fontSize: 14, color: '#1b1d29' },
    subRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    clock: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 8, backgroundColor: withAlpha(ORANGE, 0.14) },
    clockText: { fontSize: 11, fontFamily: font.headingSemibold, color: ORANGE },
    foot: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8 },
    playBig: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, marginTop: 4, borderRadius: 12, backgroundColor: withAlpha(ORANGE, 0.16) },
    playBigText: { fontFamily: font.headingSemibold, fontSize: 15.5 },
    firstRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8 },
    chips: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
    chipIcon: { width: 26, height: 26, borderRadius: 8, backgroundColor: withAlpha(colors.text, 0.1), alignItems: 'center', justifyContent: 'center' },
    chipFirst: { backgroundColor: '#f0c24a' },
    chipText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text, flexShrink: 1 },
    moreShort: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 },
    more: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, minHeight: 40 },
    moreText: { flexShrink: 1, fontFamily: font.headingSemibold, fontSize: 13, color: colors.accentActive, textAlign: 'right' },
  });
}
