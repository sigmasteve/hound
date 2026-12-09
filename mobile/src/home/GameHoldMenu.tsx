import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { BellIcon, BellSlashIcon, CaretRightIcon, EyeSlashIcon, PlayIcon, PushPinIcon, PushPinSlashIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { kindIcon } from '../data/challengeIcons';
import type { YourGame } from './YourGamesCard';

// Hold a game on Today (0356; option D of the mock-up row "Your games on
// Today", claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): its menu. Play now
// (when a turn waits), Pin first on Today or Unpin, Hide from Today (it
// stays on the Challenges tab), Quiet its turns (Up next's "Quiet this
// one") and Open the challenge.

export function GameHoldMenu({
  game,
  quiet,
  onPlay,
  onPin,
  onHide,
  onQuiet,
  onOpen,
  onClose,
}: {
  game: YourGame;
  quiet: boolean;
  onPlay: (() => void) | null;
  onPin: () => void;
  onHide: () => void;
  onQuiet: () => void;
  onOpen: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const Icon = kindIcon(game.kind);
  const ink = withAlpha(colors.text, 0.8);
  const item = (label: string, icon: React.ReactNode, onPress: () => void, sub?: string, tint?: string) => (
    <Pressable
      key={label}
      onPress={() => {
        onClose();
        onPress();
      }}
      style={({ pressed }) => [styles.item, pressed && { backgroundColor: withAlpha(colors.text, 0.06) }]}
      accessibilityRole="button"
    >
      <View style={styles.itemIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.itemText, tint ? { color: tint } : null]}>{label}</Text>
        {sub ? <Text style={styles.itemSub}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={styles.dim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
        <Pressable style={styles.card} onPress={() => {}} accessibilityRole="menu">
          <View style={styles.head}>
            <View style={styles.circle}>
              <Icon size={20} color={colors.text} weight="bold" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>
                {game.name}
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                {[game.vs ? `with ${game.vs.name}` : null, game.place, game.waiting ? 'your turn' : null].filter(Boolean).join(' · ') || 'On Today'}
              </Text>
            </View>
          </View>
          {onPlay && item('Play now', <PlayIcon size={18} color="#d9761a" weight="fill" />, onPlay, undefined, '#d9761a')}
          {game.pinned
            ? item('Unpin from Today', <PushPinSlashIcon size={18} color={ink} />, onPin)
            : item('Pin first on Today', <PushPinIcon size={18} color={ink} />, onPin)}
          {item('Hide from Today', <EyeSlashIcon size={18} color={ink} />, onHide, 'It stays on the Challenges tab')}
          {quiet
            ? item('Unquiet its turns', <BellIcon size={18} color={ink} />, onQuiet)
            : item('Quiet its turns', <BellSlashIcon size={18} color={ink} />, onQuiet, 'Out of Up next and Play your turns')}
          {item('Open the challenge', <CaretRightIcon size={18} color={ink} />, onOpen)}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    dim: { flex: 1, backgroundColor: 'rgba(8,8,16,0.45)', justifyContent: 'center', padding: 28 },
    card: { backgroundColor: colors.surface, borderRadius: 20, overflow: 'hidden', paddingBottom: 4 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, paddingBottom: 12 },
    circle: { width: 42, height: 42, borderRadius: 21, backgroundColor: withAlpha(colors.text, 0.08), alignItems: 'center', justifyContent: 'center' },
    title: { fontSize: 16.5, fontFamily: font.headingSemibold, color: colors.text },
    sub: { fontSize: 13, color: withAlpha(colors.text, 0.6) },
    item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    itemIcon: { width: 24, alignItems: 'center' },
    itemText: { fontSize: 15.5, fontFamily: font.headingSemibold, color: colors.text },
    itemSub: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
  });
}
