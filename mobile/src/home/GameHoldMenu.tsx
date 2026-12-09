import React from 'react';
import { BellIcon, BellSlashIcon, CaretRightIcon, EyeSlashIcon, PlayIcon, PushPinIcon, PushPinSlashIcon } from 'phosphor-react-native';
import { useTheme } from '../theme/ThemeContext';
import { withAlpha } from '../theme/tokens';
import { kindIcon } from '../data/challengeIcons';
import { HoldMenu, type HoldItem } from './HoldMenu';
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
  const Icon = kindIcon(game.kind);
  const ink = withAlpha(colors.text, 0.8);
  const items: HoldItem[] = [
    ...(onPlay ? [{ label: 'Play now', icon: <PlayIcon size={18} color="#d9761a" weight="fill" />, tint: '#d9761a', onPress: onPlay }] : []),
    game.pinned
      ? { label: 'Unpin from Today', icon: <PushPinSlashIcon size={18} color={ink} />, onPress: onPin }
      : { label: 'Pin first on Today', icon: <PushPinIcon size={18} color={ink} />, onPress: onPin },
    { label: 'Hide from Today', sub: 'It stays on the Challenges tab', icon: <EyeSlashIcon size={18} color={ink} />, onPress: onHide },
    quiet
      ? { label: 'Unquiet its turns', icon: <BellIcon size={18} color={ink} />, onPress: onQuiet }
      : { label: 'Quiet its turns', sub: 'Out of Up next and Play your turns', icon: <BellSlashIcon size={18} color={ink} />, onPress: onQuiet },
    { label: 'Open the challenge', icon: <CaretRightIcon size={18} color={ink} />, onPress: onOpen },
  ];
  return (
    <HoldMenu
      icon={<Icon size={20} color={colors.text} weight="bold" />}
      title={game.name}
      sub={[game.vs ? `with ${game.vs.name}` : null, game.place, game.waiting ? 'your turn' : null].filter(Boolean).join(' · ') || 'On Today'}
      items={items}
      onClose={onClose}
    />
  );
}
