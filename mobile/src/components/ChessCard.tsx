import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { usePinnedAction } from './PinnedAction';
import { BOT_NAME, moveLine, resultLine } from '../challenges/chess';
import type { ChessGame } from '../challenges/chessApi';
import { ChessBoardPicture } from '../screens/ChessScreen';
import { useStepsWord } from '../challenges/stepsWord';
import { RulesFold } from './picture/PictureFirst';

// Hound Chess on the challenge page (0238), picture first (components/
// picture/PictureFirst.tsx): whose move, the board as it stands (tap it to
// play), both sides' steps and the pieces they've freed today, the last few
// moves, the puzzle of the day, and the rules folded. "Your move"
// pins to the bottom of the page; the board to play on is ChessScreen.
export function ChessCard({
  game,
  onPlay,
  onPuzzle,
  onShare,
  onRematch,
}: {
  game: ChessGame | null;
  onPlay: () => void;
  onPuzzle: () => void;
  // Over (0244): share the result, with the final board.
  onShare?: () => void;
  // Over: the same two again, a new game.
  onRematch?: () => void;
}) {
  const { sw, SW, move } = useStepsWord();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [boardW, setBoardW] = useState(0);
  const iWon = !!game && game.status === 'final' && game.result !== 'draw' && (game.result === 'white') === (game.me === 'w');
  const pinned = usePinnedAction(
    game?.myTurn
      ? { label: game.inCheck ? 'You’re in check: your move' : 'Your move', onPress: onPlay }
      : game?.status === 'final' && onShare
        ? { label: iWon ? 'Share your win' : 'Share the game', onPress: onShare }
        : null,
  );

  if (!game) {
    return (
      <Card style={{ gap: 8 }} elevated={false}>
        <ActivityIndicator color={colors.accent} />
      </Card>
    );
  }
  const them = game.me === 'w' ? game.black : game.white;
  const themName = game.bot ? `Hound bot (${BOT_NAME[game.bot]})` : (them?.name ?? 'your opponent');
  const first = game.bot ? 'Hound bot' : themName.split(' ')[0];
  const hoursLeft = game.deadline ? Math.max(0, Math.round((new Date(game.deadline).getTime() - Date.now()) / 3600000)) : null;
  const pieces = (free: string) =>
    ['knights and bishops', 'rooks', 'the queen'].filter((_, i) => free.includes(['N', 'R', 'Q'][i])).join(', ') || 'pawns and king only';
  const recent = game.history.slice(-3).reverse();
  const myMisses = game.me === 'w' ? game.misses.w : game.misses.b;

  return (
    <Card style={{ gap: 12 }} elevated={false}>
      <View style={styles.headRow}>
        <Text style={[styles.vs, { flex: 1 }]} numberOfLines={2}>
          You’re {game.me === 'b' ? 'Black' : 'White'} vs {themName}
        </Text>
        <Text style={styles.status}>
          {game.status === 'waiting'
            ? 'Waiting'
            : game.status === 'final'
              ? 'Over'
              : game.myTurn
                ? 'Your move'
                : `${first}’s move${hoursLeft != null ? ` · ${hoursLeft}h` : ''}`}
        </Text>
      </View>

      {game.status === 'waiting' && <Text style={styles.line}>Waiting for your opponent to accept.</Text>}
      {game.status === 'final' && <Text style={styles.result}>{resultLine(game.result, game.method, game.me)}</Text>}
      {game.status === 'final' && (onRematch || (onShare && !pinned)) && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {onRematch && (
            <Pressable onPress={onRematch} style={[styles.btn, styles.btnGo, { flex: 1 }]} accessibilityRole="button">
              <Text style={styles.btnGoText}>{game.bot ? 'Play the bot again' : `Rematch ${first}`}</Text>
            </Pressable>
          )}
          {onShare && !pinned && (
            <Pressable onPress={onShare} style={[styles.btn, styles.btnQuiet, { flex: 1 }]} accessibilityRole="button">
              <Text style={styles.btnQuietText}>Share</Text>
            </Pressable>
          )}
        </View>
      )}
      {myMisses > 0 && game.status === 'active' && (
        <Text style={styles.warn}>Hound moved for you once when your 24 hours ran out. Miss the next one and the game’s lost.</Text>
      )}

      {game.status !== 'waiting' && (
        <Pressable
          onPress={onPlay}
          onLayout={(e) => setBoardW(Math.round(e.nativeEvent.layout.width))}
          accessibilityRole="button"
          accessibilityLabel={game.myTurn ? 'The board: your move' : 'The board: open it'}
        >
          {boardW > 0 && (
            <ChessBoardPicture fen={game.fen} me={game.me === 'b' ? 'b' : 'w'} last={game.history.slice(-1)[0] ?? null} inCheck={game.inCheck} width={boardW} />
          )}
        </Pressable>
      )}

      {game.status !== 'waiting' && (
        <View style={styles.sides}>
          <View style={styles.side}>
            <Text style={styles.sideLabel}>YOU · {game.steps.toLocaleString('en-US')} {SW.toUpperCase()}</Text>
            <Text style={styles.sideValue}>{pieces(game.free)}</Text>
          </View>
          <View style={styles.side}>
            <Text style={styles.sideLabel} numberOfLines={1}>
              {first.toUpperCase()}
              {game.theirSteps != null ? ` · ${game.theirSteps.toLocaleString('en-US')} ${SW.toUpperCase()}` : ''}
            </Text>
            <Text style={styles.sideValue}>{pieces(game.theirFree)}</Text>
          </View>
        </View>
      )}

      {recent.length > 0 && (
        <View style={styles.box}>
          {recent.map((m) => (
            <Text key={m.ply} style={styles.line}>
              {moveLine(m, m.side === game.me, first)}
            </Text>
          ))}
        </View>
      )}

      {!pinned && game.status !== 'waiting' && (
        <Pressable onPress={onPlay} style={[styles.btn, game.myTurn ? styles.btnGo : styles.btnQuiet]} accessibilityRole="button">
          <Text style={game.myTurn ? styles.btnGoText : styles.btnQuietText}>{game.myTurn ? 'Your move' : 'See the board'}</Text>
        </Pressable>
      )}
      <Pressable onPress={onPuzzle} style={[styles.btn, styles.btnQuiet]} accessibilityRole="button">
        <Text style={styles.btnQuietText}>Puzzle of the day</Text>
      </Pressable>

      <RulesFold>
        {`${game.status === 'waiting' ? 'You’re White, so you move first once they’re in. ' : ''}Your ${sw} free your pieces: knights and bishops at ${game.needs.knightBishop.toLocaleString('en-US')}, rooks at ${game.needs.rook.toLocaleString('en-US')}, the queen at ${game.needs.queen.toLocaleString('en-US')}${
          move ? '' : ` or after a ${game.needs.queenWorkout}-minute workout`
        }, on today’s ${sw} or yesterday’s, whichever is more. In check, everything’s free. ${game.needs.moveHours} hours a move: miss it and Hound moves for you; miss two in a row and the game’s lost.`}
      </RulesFold>
    </Card>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    headRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
    vs: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    status: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    result: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    warn: { fontSize: 13, color: colors.amber },
    sides: { flexDirection: 'row', gap: 8 },
    side: { flex: 1, borderRadius: 12, padding: 10, gap: 3, backgroundColor: withAlpha(colors.text, 0.05) },
    sideLabel: { fontFamily: font.headingSemibold, fontSize: 11, letterSpacing: 0.5, color: withAlpha(colors.text, 0.6) },
    sideValue: { fontSize: 13, color: colors.text },
    box: { gap: 6, borderRadius: 12, padding: 10, backgroundColor: withAlpha(colors.text, 0.05) },
    line: { fontSize: 13, lineHeight: 18, color: colors.text },
    btn: { minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
    btnGo: { backgroundColor: '#f08a24' },
    btnGoText: { fontFamily: font.headingSemibold, fontSize: 15, color: '#161826' },
    btnQuiet: { backgroundColor: withAlpha(colors.text, 0.08) },
    btnQuietText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
  });
}
